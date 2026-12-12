"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.discoveryStatus = discoveryStatus;
exports.scanPlugins = scanPlugins;
exports.pluginDiscovery = pluginDiscovery;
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
    const candidates = JSON.parse(String(row.found));
    return {
        owner, enabled: Boolean(row.enabled), scanning: !!running, checked: Number(row.checked), error: String(row.error),
        plugins: candidates.map(item => {
            const { product, linked } = match(item, items);
            const check = product?.syncGithub && !product.archived ? (0, catalog_1.githubStatus)(product) : undefined;
            return { name: item.name, repo: item.repo, version: item.version, productId: product?.id,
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
async function header(response) {
    const reader = response.body?.getReader();
    if (!reader)
        return;
    const bytes = new Uint8Array(8192);
    let length = 0;
    try {
        while (length < bytes.length) {
            const chunk = await reader.read();
            if (chunk.done)
                break;
            const slice = chunk.value.subarray(0, bytes.length - length);
            bytes.set(slice, length);
            length += slice.length;
        }
    }
    finally {
        await reader.cancel();
    }
    const lines = new TextDecoder().decode(bytes.subarray(0, length)).split(/[\r\n]+/);
    const field = (name) => {
        const prefix = new RegExp("^[\\t /*#@]*" + name + "\\s*:", "i");
        return lines.find(line => prefix.test(line))?.replace(prefix, "").replace(/\s*\*\/.*$/, "").trim() || "";
    };
    const name = field("Plugin Name").slice(0, 100);
    if (name)
        return { name, version: field("Version").slice(0, 50), summary: field("Description").slice(0, 200) };
}
async function inspect(repo, request) {
    const root = await github(api + "/repos/" + repo.full_name + "/contents/", request);
    const files = await root.json();
    const php = files.filter(f => f.type === "file" && f.size && /\.php$/i.test(f.name) &&
        !/^uninstall\.php$/i.test(f.name));
    for (const file of php.slice(0, 12)) {
        const url = "https://raw.githubusercontent.com/" + repo.full_name + "/HEAD/" + encodeURIComponent(file.name);
        const info = await header(await github(url, request, true));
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
function importPlugins(found, notify) {
    const items = (0, catalog_1.products)(true);
    const count = items.length;
    for (const plugin of found) {
        const { product, linked, conflict } = match(plugin, items);
        if (product || linked || conflict)
            continue;
        items.push({ id: (0, node_crypto_1.randomUUID)(), githubRepoId: plugin.id, name: plugin.name, kind: "Plugin",
            plan: "Free", summary: plugin.summary, repo: "https://github.com/" + plugin.repo,
            website: "", syncGithub: true, archived: false, releases: [] });
    }
    if (items.length !== count)
        (0, catalog_1.saveCatalog)(items, notify);
    // Keep deleted products deleted, even if the repository is renamed.
    for (const plugin of found) {
        const { product } = match(plugin, items);
        if (product)
            store_1.db.prepare("INSERT OR REPLACE INTO plugin_sources VALUES (?,?)").run(plugin.id, product.id);
    }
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
function pluginDiscovery(notify) {
    const router = (0, express_1.Router)();
    router.use((req, res, next) => { if ((0, auth_1.requireAuth)(req, res))
        next(); });
    router.get("/", (_req, res) => res.json(discoveryStatus()));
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
