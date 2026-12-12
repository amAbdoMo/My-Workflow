"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.discoveryStatus = discoveryStatus;
exports.scanHostedPrivate = scanHostedPrivate;
exports.scanPlugins = scanPlugins;
exports.pluginDiscovery = pluginDiscovery;
const githubPlugins_1 = require("../shared/githubPlugins");
const node_crypto_1 = require("node:crypto");
const express_1 = require("express");
const products_1 = require("../shared/products");
const auth_1 = require("./auth");
const catalog_1 = require("./catalog");
const store_1 = require("./store");
const owner = process.env.WIZARD_GITHUB_OWNER || "amAbdoMo";
const interval = 6 * 3600000;
const api = "https://api.github.com";
store_1.db.exec("CREATE TABLE IF NOT EXISTS plugin_discovery (" +
    "owner TEXT PRIMARY KEY, enabled INTEGER NOT NULL, checked INTEGER NOT NULL DEFAULT 0," +
    "error TEXT NOT NULL DEFAULT '', found TEXT NOT NULL DEFAULT '[]') STRICT;" +
    "CREATE TABLE IF NOT EXISTS plugin_sources (repo_id INTEGER PRIMARY KEY, product TEXT NOT NULL) STRICT");
store_1.db.prepare("INSERT OR IGNORE INTO plugin_discovery(owner,enabled) VALUES (?,?)")
    .run(owner, process.env.WIZARD_TEST_APP === "1" ? 0 : 1);
const source = store_1.db.prepare("SELECT product FROM plugin_sources WHERE repo_id=?");
const state = () => store_1.db.prepare("SELECT * FROM plugin_discovery WHERE owner=?").get(owner);
let running;
let privateRun;
let connecting = false;
store_1.db.exec("CREATE TABLE IF NOT EXISTS private_discovery (owner TEXT PRIMARY KEY, checked INTEGER NOT NULL DEFAULT 0," +
    "error TEXT NOT NULL DEFAULT '', requested INTEGER NOT NULL DEFAULT 0, found TEXT NOT NULL DEFAULT '[]') STRICT");
store_1.db.prepare("INSERT OR IGNORE INTO private_discovery(owner) VALUES (?)").run(owner);
const privateState = () => store_1.db.prepare("SELECT * FROM private_discovery WHERE owner=?").get(owner);
store_1.db.exec("CREATE TABLE IF NOT EXISTS github_access (owner TEXT PRIMARY KEY, sealed BLOB NOT NULL) STRICT");
const accessRow = () => store_1.db.prepare("SELECT sealed FROM github_access WHERE owner=?").get(owner);
const hosted = () => !!process.env.WIZARD_GITHUB_TOKEN || !!accessRow();
function saveAccess(token) {
    const iv = (0, node_crypto_1.randomBytes)(12);
    const cipher = (0, node_crypto_1.createCipheriv)("aes-256-gcm", (0, auth_1.githubStorageKey)(owner), iv);
    const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
    store_1.db.prepare("INSERT OR REPLACE INTO github_access(owner,sealed) VALUES (?,?)")
        .run(owner, Buffer.concat([iv, cipher.getAuthTag(), encrypted]));
}
function readAccess() {
    if (process.env.WIZARD_GITHUB_TOKEN)
        return process.env.WIZARD_GITHUB_TOKEN;
    const bytes = accessRow().sealed;
    const decipher = (0, node_crypto_1.createDecipheriv)("aes-256-gcm", (0, auth_1.githubStorageKey)(owner), bytes.subarray(0, 12));
    decipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8");
}
function privateDue(row, enabled) {
    return !!row.requested || (enabled && Date.now() - Number(row.checked) >= (row.error ? 3600000 : interval));
}
function match(item, items) {
    const linked = source.get(item.id)?.product;
    const product = items.find(p => p.githubRepoId === item.id || p.id === linked ||
        (0, products_1.githubRepo)(p.repo).toLowerCase() === item.repo.toLowerCase());
    const conflict = items.some(p => p.name.trim().toLowerCase() === item.name.toLowerCase());
    return { product, linked, conflict };
}
function discoveryStatus() {
    const row = state();
    const items = (0, catalog_1.products)();
    const access = privateState();
    const restricted = JSON.parse(String(access.found));
    const candidates = JSON.parse(String(row.found));
    const combined = [...restricted, ...candidates.filter(item => !restricted.some(p => p.id === item.id))];
    return {
        owner, enabled: Boolean(row.enabled), scanning: !!running || !!privateRun || connecting, checked: Number(row.checked), error: String(row.error),
        privateSource: hosted() ? "server" : "desktop", managedByHost: !!process.env.WIZARD_GITHUB_TOKEN,
        privateChecked: Number(access.checked), privateError: String(access.error),
        privateRequested: !!access.requested, privateDue: privateDue(access, !!row.enabled),
        plugins: combined.map(item => {
            const { product, linked } = match(item, items);
            const check = product?.syncGithub && !product.archived ? (0, catalog_1.githubStatus)(product) : undefined;
            return { name: item.name, repo: item.repo, version: item.version, productId: product?.id, private: !!item.private,
                releaseError: check?.error ? String(check.error) : undefined,
                status: product ? product.archived ? "Archived" : product.githubRepoId === item.id ? "Imported" : "Existing" :
                    linked ? "Removed" : "Name conflict" };
        }),
    };
}
async function github(url, request, range = false) {
    const response = await request(url, {
        headers: { "User-Agent": "WorkflowY-plugin-discovery", ...(range ? { Range: "bytes=0-8191" } : {}) },
        signal: AbortSignal.timeout(10000), redirect: "error",
    });
    if (!response.ok) {
        await response.body?.cancel();
        if (response.status === 429 || response.headers.get("x-ratelimit-remaining") === "0") {
            throw new Error("GitHub’s request limit was reached. Try scanning again in an hour.");
        }
        throw new Error("GitHub returned " + response.status + ". Try scanning again later.");
    }
    return response;
}
async function inspect(repo, request) {
    const root = await github(api + "/repos/" + repo.full_name + "/contents/", request);
    const files = await root.json();
    const php = files.filter(f => f.type === "file" && f.size && /\.php$/i.test(f.name) &&
        !/^uninstall\.php$/i.test(f.name));
    for (const file of php.slice(0, 12)) {
        const url = "https://raw.githubusercontent.com/" + repo.full_name + "/HEAD/" + encodeURIComponent(file.name);
        const info = await (0, githubPlugins_1.header)(await github(url, request, true));
        if (info)
            return { ...info, id: repo.id, repo: repo.full_name, pushedAt: repo.pushed_at };
    }
}
async function discover(request, force) {
    const repos = [];
    for (let page = 1; page <= 5; page++) {
        const response = await github(api + "/users/" + encodeURIComponent(owner) + "/repos?type=owner&sort=pushed&per_page=100&page=" + page, request);
        const batch = await response.json();
        for (const repo of batch) {
            if (repo.fork || repo.private || repo.archived || repo.disabled || !repo.size ||
                !/^[\w-]+\/[\w.-]+$/.test(repo.full_name) ||
                repo.full_name.split("/")[0].toLowerCase() !== owner.toLowerCase())
                continue;
            if (repo.language === "PHP" || /wordpress|plugin|\bwp[-_]/i.test([repo.full_name, ...(repo.topics ?? [])].join(" ")))
                repos.push(repo);
        }
        if (batch.length < 100)
            break;
    }
    const found = [];
    const previous = JSON.parse(String(state().found));
    const failures = [];
    for (const repo of repos) {
        const cached = previous.find(p => p.id === repo.id && p.repo === repo.full_name);
        if (!force && cached?.pushedAt && cached.pushedAt === repo.pushed_at) {
            found.push(cached);
            continue;
        }
        try {
            const plugin = await inspect(repo, request);
            if (plugin)
                found.push(plugin);
        }
        catch {
            failures.push(repo.full_name);
            if (cached)
                found.push(cached);
        }
    }
    const error = failures.length ? "Could not check " + failures.join(", ") + ". Try scanning again later." : "";
    return { found, error };
}
// Re-read after the network work and merge without replacing changes made during the scan.
function importPlugins(found, notify, reports = []) {
    const items = (0, catalog_1.products)(true);
    const checks = new Map();
    let changed = false;
    for (const plugin of found) {
        const { product: existing, linked, conflict } = match(plugin, items);
        let product = existing;
        if (!product) {
            if (linked || conflict)
                continue;
            product = { id: (0, node_crypto_1.randomUUID)(), githubRepoId: plugin.id, name: plugin.name, kind: "Plugin",
                plan: plugin.private ? "Pro" : "Free", summary: plugin.summary, repo: "https://github.com/" + plugin.repo,
                website: "", syncGithub: true, archived: false, releases: [] };
            items.push(product);
            changed = true;
        }
        if (product.archived || (0, products_1.githubRepo)(product.repo).toLowerCase() !== plugin.repo.toLowerCase())
            continue;
        if (!!product.githubPrivate !== !!plugin.private) {
            product.githubPrivate = !!plugin.private;
            changed = true;
        }
        const report = reports.find(p => p.id === plugin.id);
        if (report && product.syncGithub) {
            const { added, downloads } = (0, catalog_1.mergeReleases)(product, report.releases);
            checks.set(product, downloads);
            if (added)
                changed = true;
        }
    }
    if (changed)
        (0, catalog_1.saveCatalog)(items, notify);
    for (const [product, downloads] of checks)
        (0, catalog_1.recordGithubCheck)(product, "", downloads);
    // Keep deleted products deleted, even if the repository is renamed.
    for (const plugin of found) {
        const { product } = match(plugin, items);
        if (product)
            store_1.db.prepare("INSERT OR REPLACE INTO plugin_sources VALUES (?,?)").run(plugin.id, product.id);
    }
}
function acceptPrivateScan(report, notify) {
    const found = report.plugins.map(p => ({
        id: p.id, repo: p.repo, name: p.name, version: p.version, summary: p.summary, private: true, pushedAt: "",
    }));
    importPlugins(found, notify, report.plugins);
    const error = report.failed ? "Some private repositories could not be read. Check GitHub access and scan again." : "";
    store_1.db.prepare("UPDATE private_discovery SET checked=?,error=?,requested=0,found=? WHERE owner=?")
        .run(Date.now(), error, JSON.stringify(found), owner);
}
function privateFailure(message) {
    store_1.db.prepare("UPDATE private_discovery SET checked=?,error=?,requested=0 WHERE owner=?").run(Date.now(), message, owner);
}
function scanHostedPrivate(notify, force = false, request = fetch) {
    if (privateRun)
        return privateRun;
    if (connecting || !hosted() || (!force && !privateDue(privateState(), !!state().enabled)))
        return;
    privateRun = Promise.resolve().then(() => (0, githubPlugins_1.readHostedPlugins)(owner, readAccess(), request)).then(report => {
        if (force || state().enabled)
            acceptPrivateScan(report, notify);
    }).catch(() => privateFailure("Private import failed. Check the server token and repository access."))
        .finally(() => { privateRun = undefined; });
    return privateRun;
}
function validReport(report) {
    const text = (v, max) => typeof v === "string" && v.length <= max;
    return typeof report?.failed === "boolean" && Array.isArray(report.plugins) && report.plugins.length <= 500 &&
        report.plugins.every(p => p && Number.isSafeInteger(p.id) && text(p.repo, 150) && /^[\w-]+\/[\w.-]+$/.test(p.repo) &&
            p.repo.split("/")[0].toLowerCase() === owner.toLowerCase() && text(p.name, 100) && p.name.trim() &&
            text(p.summary, 200) && text(p.version, 50) && Array.isArray(p.releases) && p.releases.length <= 500 &&
            p.releases.every(r => r && Number.isSafeInteger(r.id) && text(r.version, 128) && text(r.notes, 16000) &&
                text(r.date, 10) && /^\d{4}-\d\d-\d\d$/.test(r.date) && Number.isSafeInteger(r.downloads)));
}
function scanPlugins(notify, force = false, request = fetch) {
    if (running)
        return running;
    const row = state();
    if (!force && (!row.enabled || Date.now() - Number(row.checked) < (row.error ? 3600000 : interval)))
        return;
    running = (async () => {
        try {
            const { found, error } = await discover(request, force);
            if (!force && !state().enabled)
                return;
            importPlugins(found, notify);
            store_1.db.prepare("UPDATE plugin_discovery SET checked=?,error=?,found=? WHERE owner=?")
                .run(Date.now(), error, JSON.stringify(found), owner);
        }
        catch (e) {
            store_1.db.prepare("UPDATE plugin_discovery SET checked=?, error=? WHERE owner=?")
                .run(Date.now(), e instanceof Error ? e.message : "Could not scan GitHub.", owner);
        }
    })().finally(() => { running = undefined; });
    return running;
}
function pluginDiscovery(notify, requestDesktop) {
    const router = (0, express_1.Router)();
    router.use((req, res, next) => { if ((0, auth_1.requireAuth)(req, res))
        next(); });
    router.get("/", (_req, res) => res.json(discoveryStatus()));
    router.put("/access", async (req, res) => {
        if (process.env.WIZARD_GITHUB_TOKEN)
            return res.status(409).json({ error: "Access is managed by your host." });
        if (connecting || privateRun)
            return res.status(409).json({ error: "Wait for the private scan to finish." });
        if (req.body?.disconnect === true) {
            store_1.db.prepare("DELETE FROM github_access WHERE owner=?").run(owner);
            store_1.db.prepare("UPDATE private_discovery SET error='', checked=0, requested=0 WHERE owner=?").run(owner);
            return res.json(discoveryStatus());
        }
        const token = req.body?.token;
        if (typeof token !== "string" || !/^github_pat_[A-Za-z0-9_]{20,240}$/.test(token)) {
            return res.status(400).json({ error: "Use a fine-grained GitHub token for your private plugins." });
        }
        connecting = true;
        try {
            const report = await (0, githubPlugins_1.readHostedPlugins)(owner, token).catch(() => null);
            if (!report?.plugins.length || report.failed) {
                return res.status(422).json({ error: "Select a private plugin repository owned by " + owner + " and grant read access to Contents. Check that the token is still valid." });
            }
            acceptPrivateScan(report, notify);
            saveAccess(token);
        }
        catch {
            return res.status(500).json({ error: "Could not save the GitHub connection. Try again." });
        }
        finally {
            connecting = false;
        }
        res.json(discoveryStatus());
    });
    router.post("/private", async (req, res, next) => {
        try {
            if (hosted())
                await scanHostedPrivate(notify, true);
            else if (req.body?.request === true) {
                store_1.db.prepare("UPDATE private_discovery SET requested=1 WHERE owner=?").run(owner);
                requestDesktop();
            }
            else if (req.body?.unavailable === true)
                privateFailure("Check the GitHub CLI sign-in on your Windows PC.");
            else if (validReport(req.body))
                acceptPrivateScan(req.body, notify);
            else
                return res.status(400).json({ error: "Invalid private plugin report." });
            res.json(discoveryStatus());
        }
        catch (e) {
            next(e);
        }
    });
    router.put("/", (req, res) => {
        if (typeof req.body?.enabled !== "boolean")
            return res.status(400).json({ error: "Choose whether to import automatically." });
        store_1.db.prepare("UPDATE plugin_discovery SET enabled=? WHERE owner=?").run(Number(req.body.enabled), owner);
        res.json(discoveryStatus());
    });
    router.post("/", async (_req, res, next) => {
        try {
            await scanPlugins(notify, true);
            await (0, catalog_1.syncDue)(notify);
            res.json(discoveryStatus());
        }
        catch (e) {
            next(e);
        }
    });
    return router;
}
