"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.distribution = distribution;
const express_1 = require("express");
const node_crypto_1 = require("node:crypto");
const node_zlib_1 = require("node:zlib");
const node_path_1 = require("node:path");
const node_fs_1 = require("node:fs");
const yauzl_1 = require("yauzl");
const auth_1 = require("./auth");
const store_1 = require("./store");
const installations_1 = require("./installations");
const catalog_1 = require("./catalog");
const products_1 = require("../shared/products");
const folder = (0, node_path_1.join)(store_1.DATA_DIR, "product-packages");
const numberVersion = /^\d+(?:\.\d+){0,3}$/;
const byVersion = new Intl.Collator("en", { numeric: true });
async function inspectArchive(buffer) {
    const zip = await (0, yauzl_1.fromBufferPromise)(buffer, { lazyEntries: true, strictFileNames: true });
    let total = 0;
    let files = 0;
    const names = new Set();
    try {
        if (zip.entryCount > 10000)
            throw new Error();
        for await (const entry of zip.eachEntry()) {
            const name = entry.fileName.toLowerCase();
            total += entry.uncompressedSize;
            if (total > 150 * 1024 ** 2 || entry.isEncrypted() || names.has(name) || /[:\0]/.test(name) ||
                (entry.externalFileAttributes >>> 16 & 0xf000) === 0xa000)
                throw new Error();
            names.add(name);
            if (name.endsWith("/"))
                continue;
            const stream = await zip.openReadStreamPromise(entry);
            let sum = 0;
            for await (const chunk of stream)
                sum = (0, node_zlib_1.crc32)(chunk, sum);
            if (sum !== entry.crc32)
                throw new Error();
            files++;
        }
        if (!files)
            throw new Error();
    }
    finally {
        zip.close();
    }
}
store_1.db.exec("CREATE TABLE IF NOT EXISTS packages (" +
    "product TEXT NOT NULL, releaseId TEXT NOT NULL, version TEXT NOT NULL, edition TEXT NOT NULL," +
    "file TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL, downloads INTEGER NOT NULL DEFAULT 0," +
    "PRIMARY KEY(product,releaseId)) STRICT");
store_1.db.exec("CREATE INDEX IF NOT EXISTS free_install_last_seen ON installations(last_seen) WHERE license=''");
store_1.db.exec("CREATE TABLE IF NOT EXISTS update_checks (product TEXT NOT NULL, edition TEXT NOT NULL, " +
    "checked INTEGER NOT NULL, PRIMARY KEY(product,edition)) STRICT");
function packages(product) {
    return store_1.db.prepare("SELECT * FROM packages WHERE product=?").all(product.id).map(row => ({
        releaseId: String(row.releaseId), version: String(row.version), edition: String(row.edition),
        size: Number(row.size), downloads: Number(row.downloads), file: String(row.file), sha256: String(row.sha256),
        live: !product.archived && !!row.file && product.plan.split(" + ").includes(String(row.edition)) &&
            product.releases.some(r => !r.draft && r.id === row.releaseId &&
                r.version === row.version && r.edition === row.edition),
    }));
}
function distribution(notify) {
    const router = (0, express_1.Router)();
    router.use((_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
    router.post(["/check", "/download"], (req, res) => {
        const { productId, edition, version, key, installation } = req.body ?? {};
        if (typeof productId !== "string" || (version !== undefined && typeof version !== "string")) {
            return res.status(400).json({ error: "Send a product ID and version." });
        }
        const product = (0, catalog_1.products)().find(p => p.id === productId && !p.archived);
        if (!product || !product.plan.split(" + ").includes(edition))
            return res.status(404).json({ error: "Unknown product or edition." });
        if (edition === "Pro" && !(0, installations_1.checkLicense)(store_1.db, product.id, key, installation)) {
            return res.status(403).json({ error: "Check your license and installation limit." });
        }
        const builds = packages(product).filter(row => row.live && row.edition === edition)
            .sort((a, b) => byVersion.compare(b.version, a.version));
        if (req.path === "/check") {
            if (edition === "Free" && builds.length)
                (0, installations_1.noteFreeInstall)(store_1.db, product.id, installation);
            if (version && typeof installation === "string" && installation.trim()) {
                store_1.db.prepare("INSERT OR REPLACE INTO update_checks VALUES (?,?,?)").run(product.id, edition, Date.now());
            }
            if (!builds.length)
                return res.json({ update: false });
            const latest = builds[0];
            return res.json({ update: !version || byVersion.compare(latest.version, String(version)) > 0,
                version: latest.version, sha256: latest.sha256, size: latest.size });
        }
        const build = builds.find(item => item.version === version);
        if (!build || !(0, node_fs_1.existsSync)((0, node_path_1.join)(folder, build.file)))
            return res.status(404).json({ error: "No ZIP published for this version." });
        res.setHeader("Accept-Ranges", "none");
        res.setHeader("Content-Disposition", 'attachment; filename="update-' + build.version + '.zip"');
        res.type("application/zip");
        res.once("finish", () => {
            if (res.statusCode === 200)
                store_1.db.prepare("UPDATE packages SET downloads=downloads+1 WHERE file=?").run(build.file);
        });
        res.sendFile((0, node_path_1.join)(folder, build.file), { acceptRanges: false, cacheControl: false });
    });
    router.get("/wordpress", (_req, res) => {
        res.download((0, node_path_1.join)(__dirname, "workflowy-updates.php"), "workflowy-updates.php");
    });
    router.use((req, res, next) => { if ((0, auth_1.requireAuth)(req, res))
        next(); });
    router.get("/renewals", (_req, res) => res.json((0, catalog_1.renewals)()));
    router.get("/:id", (req, res) => {
        const product = (0, catalog_1.products)().find(p => p.id === req.params.id);
        if (!product)
            return res.status(404).json({ error: "Waiting for this product to sync. Refresh in a moment." });
        const builds = packages(product);
        const active = store_1.db.prepare("SELECT count(*) AS total FROM installations i LEFT JOIN product_licenses l ON i.license=l.id " +
            "WHERE i.product=? AND i.last_seen>=? AND ((? AND i.license='') OR (? AND l.revoked=0 AND (l.expires='' OR l.expires>=?)))")
            .get(product.id, Date.now() - 30 * 86400000, Number(product.plan !== "Pro"), Number((0, products_1.hasPro)(product)), (0, installations_1.dateUTC)()).total;
        const hasLicenses = !!store_1.db.prepare("SELECT 1 FROM product_licenses WHERE product=? LIMIT 1").get(product.id);
        const checks = store_1.db.prepare("SELECT edition,checked FROM update_checks WHERE product=?").all(product.id);
        res.json({ checks, hasLicenses, github: (0, catalog_1.githubStatus)(product), active, downloads: builds.reduce((n, b) => n + b.downloads, 0),
            packages: builds.filter(b => b.file).map(({ file, sha256, ...data }) => data) });
    });
    router.post("/:id/github", async (req, res) => {
        try {
            const product = (0, catalog_1.products)().find(p => p.id === req.params.id);
            if (!product)
                return res.status(404).json({ error: "Wait for product sync and try again." });
            res.json({ added: await (0, catalog_1.syncReleases)(product, notify) });
        }
        catch (e) {
            res.status(400).json({ error: e instanceof Error ? e.message : "Could not sync." });
        }
    });
    router.post("/:id/:release/publish", (0, express_1.raw)({ type: "application/zip", limit: "32mb", inflate: false }), async (req, res, next) => {
        try {
            if (!Buffer.isBuffer(req.body))
                throw new Error();
            await inspectArchive(req.body);
        }
        catch {
            return res.status(400).json({ error: "Use a valid ZIP with files, under 32 MB and 150 MB unpacked, without encryption or symlinks." });
        }
        try {
            const product = (0, catalog_1.products)().find(p => p.id === req.params.id && !p.archived);
            const release = product?.releases.find(r => r.id === req.params.release && r.draft === (req.query.draft === "true"));
            if (!release || !product?.plan.split(" + ").includes(release.edition) || release.version !== req.query.version || release.edition !== req.query.edition ||
                !numberVersion.test(release.version))
                return res.status(409).json({ error: "The release changed or is still syncing. Reopen it and try again." });
            const file = (0, node_crypto_1.randomUUID)() + ".zip";
            (0, node_fs_1.mkdirSync)(folder, { recursive: true, mode: 0o700 });
            (0, node_fs_1.writeFileSync)((0, node_path_1.join)(folder, file), req.body, { mode: 0o600, flag: "wx" });
            try {
                const result = store_1.db.prepare("INSERT INTO packages(product,releaseId,version,edition,file,size,sha256) VALUES (?,?,?,?,?,?,?) " +
                    "ON CONFLICT(product,releaseId) DO UPDATE SET version=excluded.version, edition=excluded.edition, " +
                    "file=excluded.file,size=excluded.size,sha256=excluded.sha256 WHERE packages.file=''")
                    .run(req.params.id, release.id, release.version, release.edition, file, req.body.length, (0, node_crypto_1.createHash)("sha256").update(req.body).digest("hex"));
                if (!result.changes) {
                    (0, node_fs_1.unlinkSync)((0, node_path_1.join)(folder, file));
                    return res.status(409).json({ error: "Withdraw the current ZIP before replacing it." });
                }
            }
            catch (e) {
                (0, node_fs_1.unlinkSync)((0, node_path_1.join)(folder, file));
                throw e;
            }
            res.json({ ok: true });
        }
        catch (e) {
            next(e);
        }
    });
    router.post("/:id/:release/withdraw", (req, res) => {
        const row = store_1.db.prepare("SELECT file FROM packages WHERE product=? AND releaseId=? AND file<>''")
            .get(req.params.id, req.params.release);
        if (!row)
            return res.status(404).json({ error: "Package already withdrawn." });
        const path = (0, node_path_1.join)(folder, String(row.file));
        if ((0, node_fs_1.existsSync)(path))
            (0, node_fs_1.unlinkSync)(path);
        store_1.db.prepare("UPDATE packages SET file='',size=0 WHERE file=?").run(row.file);
        res.json({ ok: true });
    });
    return router;
}
