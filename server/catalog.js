"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.products = products;
exports.saveCatalog = saveCatalog;
exports.renewals = renewals;
exports.githubStatus = githubStatus;
exports.mergeReleases = mergeReleases;
exports.recordGithubCheck = recordGithubCheck;
exports.syncReleases = syncReleases;
exports.syncDue = syncDue;
const products_1 = require("../shared/products");
const store_1 = require("./store");
const installations_1 = require("./installations");
store_1.db.exec("CREATE TABLE IF NOT EXISTS github_checks (" +
    "product TEXT PRIMARY KEY, repo TEXT NOT NULL, checked TEXT NOT NULL, downloads INTEGER NOT NULL, error TEXT NOT NULL) STRICT");
function products(strict = false) {
    const value = (0, store_1.get)(products_1.PRODUCTS_KEY)?.value;
    if (value == null)
        return [];
    try {
        const items = typeof value === "string" ? JSON.parse(value) : value;
        if (Array.isArray(items) && items.every(p => typeof p?.id === "string" && Array.isArray(p.releases)))
            return items;
    }
    catch { /* Invalid client data must not interrupt reminder delivery. */ }
    if (strict)
        throw new Error("Could not read the product library. No plugins were added.");
    return [];
}
function saveCatalog(items, notify) {
    const value = JSON.stringify(items);
    if (Buffer.byteLength(value) > 2000000)
        throw new Error("The product library is too large to sync safely.");
    (0, store_1.mergeEntries)([{ key: products_1.PRODUCTS_KEY, value, updatedAt: Math.max(Date.now(), Number((0, store_1.get)(products_1.PRODUCTS_KEY)?.updatedAt || 0) + 1) }]);
    notify();
}
function renewals() {
    const due = store_1.db.prepare("SELECT id,product,customer,expires,suffix FROM product_licenses " +
        "WHERE revoked=0 AND expires BETWEEN ? AND ? ORDER BY expires").all((0, installations_1.dateUTC)(-30), (0, installations_1.dateUTC)(30));
    if (!due.length)
        return [];
    const names = new Map(products().filter(products_1.hasPro).map(p => [p.id, p.name]));
    return due.filter(row => names.has(String(row.product))).map(row => ({ ...row, name: names.get(String(row.product)) }));
}
function githubStatus(product) {
    return store_1.db.prepare("SELECT checked,downloads,error FROM github_checks WHERE product=? AND repo=?")
        .get(product.id, (0, products_1.githubRepo)(product.repo));
}
const syncing = new Set();
function mergeReleases(product, entries) {
    const edition = product.plan === "Pro" ? "Pro" : "Free";
    const known = new Set(product.releases.filter(r => r.edition === edition).map(r => (0, products_1.tag)(r.version).toLowerCase()));
    const additions = [];
    let downloads = 0;
    for (const item of entries) {
        downloads += item.downloads;
        const version = item.version.trim().replace(/^v(?=\d)/i, "");
        const normalized = (0, products_1.tag)(version).toLowerCase();
        if (!version || known.has(normalized) || product.releases.some(r => r.githubId === item.id) ||
            product.pausedReleases?.some(r => r.githubId === item.id))
            continue;
        known.add(normalized);
        additions.push({ id: "github-" + item.id, githubId: item.id, version, edition, draft: false,
            date: item.date, url: item.url ?? "https://github.com/" + (0, products_1.githubRepo)(product.repo) + "/releases/tag/" + encodeURIComponent(item.version),
            notes: item.notes });
    }
    if (additions.length) {
        product.releases.push(...additions);
        product.releases.sort(products_1.releaseOrder);
    }
    return { added: additions.length, downloads };
}
function recordGithubCheck(product, error, downloads) {
    store_1.db.prepare("INSERT OR REPLACE INTO github_checks VALUES (?,?,?,?,?)")
        .run(product.id, (0, products_1.githubRepo)(product.repo), new Date().toISOString(), downloads, error);
}
async function syncReleases(product, notify, request = fetch) {
    const repo = (0, products_1.githubRepo)(product.repo);
    if (!repo || !product.syncGithub || product.archived)
        throw new Error("Enable GitHub sync for an active product first.");
    if (syncing.has(product.id))
        throw new Error("A sync is already running.");
    if (product.githubPrivate)
        throw new Error("Use GitHub import to refresh private repositories.");
    syncing.add(product.id);
    try {
        const releases = [];
        for (let page = 1; page <= 5; page++) {
            const response = await request("https://api.github.com/repos/" + repo + "/releases?per_page=100&page=" + page, {
                headers: { Accept: "application/vnd.github+json", "User-Agent": "WorkflowY-releases" },
                redirect: "error", signal: AbortSignal.timeout(10000),
            });
            if (response.status === 429 || response.headers.get("x-ratelimit-remaining") === "0" && !response.ok) {
                throw new Error("GitHub’s request limit was reached. WorkflowY will retry in an hour.");
            }
            if (!response.ok)
                throw new Error(response.status === 404 ? "Check the public repository URL." : "GitHub returned " + response.status + ". Try again later.");
            const batch = await response.json();
            if (!Array.isArray(batch))
                throw new Error("Invalid release data.");
            releases.push(...batch.filter(item => !item.draft && !item.prerelease && item.published_at && item.tag_name));
            if (batch.length < 100)
                break;
        }
        // Reread after every network wait. A user may have edited a version during the fetch.
        const items = products();
        const current = items.find(p => p.id === product.id);
        if (!current?.syncGithub || current.archived || (0, products_1.githubRepo)(current.repo) !== repo)
            throw new Error("Repository settings changed.");
        const { added, downloads } = mergeReleases(current, releases.map(item => ({
            id: item.id, version: item.tag_name, date: item.published_at.slice(0, 10), url: item.html_url,
            notes: String(item.body || "").slice(0, 16000),
            downloads: item.assets.reduce((sum, asset) => sum + asset.download_count, 0),
        })));
        if (added)
            saveCatalog(items, notify);
        recordGithubCheck(product, "", downloads);
        return added;
    }
    catch (e) {
        const error = e instanceof Error ? e.message : "GitHub is unavailable.";
        recordGithubCheck(product, error, Number(githubStatus(product)?.downloads ?? 0));
        throw new Error(error);
    }
    finally {
        syncing.delete(product.id);
    }
}
async function syncDue(notify, request = fetch) {
    store_1.db.prepare("DELETE FROM installations WHERE license='' AND last_seen<?").run(Date.now() - 30 * 86400000);
    for (const product of products()) {
        if (product.githubPrivate || !product.syncGithub || product.archived || !(0, products_1.githubRepo)(product.repo))
            continue;
        const last = githubStatus(product);
        if (last && Date.now() - Date.parse(String(last.checked)) < (last.error ? 1 : 6) * 3600000)
            continue;
        try {
            await syncReleases(product, notify, request);
        }
        catch { /* status is shown in Products */ }
    }
}
