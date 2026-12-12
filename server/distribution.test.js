"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const products_1 = require("../shared/products");
const installations_1 = require("./installations");
const githubPlugins_1 = require("../shared/githubPlugins");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "workflowy-delivery-"));
process.env.WIZARD_DATA_DIR = dir;
process.env.WIZARD_TEST_APP = "1";
const store = require("./store");
const { app } = require("./index");
const catalog = require("./catalog");
const discovery = require("./pluginDiscovery");
const token = require("./auth").issueToken();
const server = app.listen(0, "127.0.0.1");
test.before(async () => { if (!server.listening)
    await require("node:events").once(server, "listening"); });
test.after(() => {
    server.close();
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
});
const zip = Buffer.from("UEsDBBQAAAAAAOZujF3DdgvxBgAAAAYAAAAYAAAAc2FtcGxlLXBsdWdpbi9yZWFkbWUudHh0c2FtcGxlUEsBAhQAFAAAAAAA5m6MXcN2C/EGAAAABgAAABgAAAAAAAAAAAAAAIABAAAAAHNhbXBsZS1wbHVnaW4vcmVhZG1lLnR4dFBLBQYAAAAAAQABAEYAAAA8AAAAAAA=", "base64");
const product = {
    id: "test", name: "Test", repo: "https://github.com/example/demo", syncGithub: true, kind: "Plugin",
    summary: "", plan: "Free + Pro", website: "", archived: false, releases: [
        { id: "pro", version: "1.2", date: "2026-01-01", edition: "Pro", notes: "", draft: false, url: "" },
        { id: "free", version: "1.0", date: "2026-01-01", edition: "Free", notes: "Custom", draft: false, url: "" },
    ]
};
store.mergeEntries([{ key: products_1.PRODUCTS_KEY, value: JSON.stringify([product]), updatedAt: Date.now() }]);
function call(route, data, admin = true, method = data ? "POST" : "GET") {
    const base = "http://127.0.0.1:" + server.address().port;
    return fetch(base + "/api/" + route, { method, headers: {
            "Content-Type": Buffer.isBuffer(data) ? "application/zip" : "application/json",
            Authorization: admin ? "Bearer " + token : "",
        }, body: Buffer.isBuffer(data) ? data : JSON.stringify(data) });
}
test("GitHub sync keeps manual notes, ignores prereleases and imports stable versions once", async () => {
    const git = async (url) => {
        assert.equal(String(url), "https://api.github.com/repos/example/demo/releases?per_page=100&page=1");
        return Response.json(["v1.0", "v2.0", "v3-beta"].map((tag_name, id) => ({
            id: id + 1, tag_name, published_at: "2026-02-01", html_url: "https://github.com/example/demo",
            prerelease: id === 2, body: "New feature", assets: [{ download_count: 5 }],
        })));
    };
    let sent = 0;
    const sync = () => catalog.syncReleases(product, () => sent++, git);
    assert.equal(await sync(), 1);
    assert.equal(await sync(), 0);
    assert.equal(sent, 1);
    assert.equal(catalog.githubStatus(product)?.downloads, 10);
    const versions = catalog.products()[0].releases;
    assert.equal(versions.length, 3);
    assert.equal(versions[0].version, "2.0");
    assert.equal(versions.find(v => v.id === "free")?.notes, "Custom");
});
test("hosted updates enforce limits, protect the ZIP, and count transfers and active sites", async () => {
    const publish = "updates/test/pro/publish?edition=Pro&version=1.2";
    assert.equal((await call(publish, zip, false)).status, 401);
    assert.equal((await call(publish, Buffer.from("invalid"))).status, 400);
    assert.equal((await call(publish, zip)).status, 200);
    assert.equal((await call(publish, zip)).status, 409);
    const issued = await (await call("licenses/test", { customer: "Test", expires: "", seats: 1 })).json();
    const body = { productId: "test", edition: "Pro", key: issued.key, installation: "Example.COM", version: "1.2" };
    const check = (data) => call("updates/check", data, false);
    const download = () => call("updates/download", body, false);
    assert.equal((await check({ ...body, installation: "" })).status, 403);
    assert.equal((await (await check({ ...body, version: "1.0" })).json()).update, true);
    assert.equal((await check({ ...body, installation: "https://example.com/" })).status, 200);
    assert.equal((await check({ ...body, installation: "other.com" })).status, 403);
    assert.deepEqual(Buffer.from(await (await download()).arrayBuffer()), zip);
    const license = "licenses/test/" + issued.license.id;
    await call(license, { revoked: true }, true, "PUT");
    assert.equal((await download()).status, 403);
    await call(license, { revoked: false }, true, "PUT");
    await call(license, { release: "example.com" }, true, "PUT");
    assert.equal((await check({ ...body, installation: "other.com" })).status, 200);
    const stats = await (await call("updates/test")).json();
    assert.equal(stats.active, 1);
    assert.equal(stats.downloads, 1);
    const original = catalog.products();
    const free = original.map(p => ({ ...p, plan: "Free", releases: p.releases.map(r => ({ ...r, edition: "Free" })) }));
    catalog.saveCatalog(free, () => { });
    assert.equal((await download()).status, 404);
    assert.equal((await call("updates/download", { productId: "test", edition: "Free", version: "1.2" }, false)).status, 404);
    const paused = await (await call("updates/test")).json();
    assert.equal(paused.active, 0);
    assert.equal(paused.hasLicenses, true);
    assert.equal(paused.packages[0].live, false);
    catalog.saveCatalog(original, () => { });
    await call("updates/test/pro/withdraw", {});
    assert.equal((await call("updates/download", { ...body, installation: "other.com" }, false)).status, 404);
    assert.equal((await call("updates/test/free/publish?edition=Free&version=1.0", zip)).status, 200);
    assert.equal((await call("updates/download", { productId: "test", edition: "Free", version: "1.0" }, false)).status, 200);
});
test("one renewal reminder per expiry and an extension removes it from the upcoming list", async () => {
    const reminders = require("./reminders");
    await call("licenses/test", { customer: "Renew", expires: (0, installations_1.dateUTC)(3), seats: 1 });
    const [entry] = catalog.renewals();
    assert.equal(entry.name, "Test");
    const original = catalog.products();
    catalog.saveCatalog(original.map(p => ({ ...p, plan: "Free" })), () => { });
    assert.equal(catalog.renewals().length, 0);
    catalog.saveCatalog(original, () => { });
    const result = reminders._collectDue();
    assert.equal(result.fresh.length, 1);
    assert.equal(result.fresh[0].paymentId, "renewal-" + entry.id + "-" + entry.expires);
    assert.equal(reminders._collectDue().fresh.length, 0);
    await call("licenses/test/" + entry.id, { expires: (0, installations_1.dateUTC)(60) }, true, "PUT");
    assert.equal(catalog.renewals().length, 0);
});
test("a staged ZIP stays private until publication and follows the draft state", async () => {
    const draft = { ...product.releases[1], id: "private", version: "4.0", draft: true };
    function save(isDraft) {
        const items = catalog.products();
        items[0].releases = [{ ...draft, draft: isDraft }, ...items[0].releases.filter(r => r.id !== draft.id)];
        store.mergeEntries([{ key: products_1.PRODUCTS_KEY, value: JSON.stringify(items), updatedAt: Number(store.get(products_1.PRODUCTS_KEY)?.updatedAt) + 1 }]);
    }
    save(true);
    const path = "updates/test/private/publish?edition=Free&version=4.0";
    assert.equal((await call(path, zip)).status, 409);
    assert.equal((await call(path + "&draft=true", zip)).status, 200);
    const body = { productId: "test", edition: "Free", installation: "site.test", version: "4.0" };
    const download = () => call("updates/download", body, false);
    assert.equal((await download()).status, 404);
    const check = async () => await (await call("updates/check", { ...body, version: "1.0" }, false)).json();
    assert.equal((await check()).update, false);
    const stats = await (await call("updates/test")).json();
    assert.ok(stats.checks.some(c => c.edition === "Free"));
    save(false);
    assert.equal((await check()).update, true);
    assert.equal((await download()).status, 200);
    save(true);
    assert.equal((await download()).status, 404);
});
test("plugin discovery authenticates controls and preserves edits, conflicts and deletions", async () => {
    const route = "github/plugins";
    assert.equal((await call(route, undefined, false)).status, 401);
    assert.equal((await call(route, {}, false)).status, 401);
    assert.equal((await call(route, { enabled: true }, false, "PUT")).status, 401);
    const owner = discovery.discoveryStatus().owner;
    const repo = (id, extra = {}) => ({ id, full_name: owner + "/plugin-" + id, size: 30,
        language: "PHP", pushed_at: "2026-01-01", ...extra });
    const entries = [repo(1), repo(2), repo(3, { fork: true }), repo(4, { private: true }),
        repo(5, { archived: true }), repo(6), repo(7)];
    let calls = 0;
    const request = async (input) => {
        calls++;
        const url = String(input);
        if (url.includes("/users/"))
            return Response.json(entries);
        if (url.includes("/contents/"))
            return Response.json([{ type: "file", size: 20, name: "main.php" }]);
        if (url.includes("/plugin-6/"))
            return new Response("<?php /* Theme Name: Example */");
        if (url.includes("/plugin-7/"))
            return new Response("", { status: 404 });
        return new Response("<?php\n * Plugin name: " + (url.includes("/plugin-2/") ? product.name : "Example plugin") +
            "\n * Version: 1.1\n * Description: Imported description\n */");
    };
    let changes = 0;
    const notify = () => changes++;
    await discovery.scanPlugins(notify, false, request);
    assert.equal(calls, 0);
    await call(route, { enabled: true }, true, "PUT");
    await Promise.all([discovery.scanPlugins(notify, false, request), discovery.scanPlugins(notify, false, request)]);
    assert.equal(changes, 1);
    const status = discovery.discoveryStatus();
    assert.match(status.error, /plugin-7/);
    assert.deepEqual(status.plugins.map(p => p.status), ["Imported", "Name conflict"]);
    const item = catalog.products().find(p => p.githubRepoId === 1);
    assert.equal(item.summary, "Imported description");
    assert.equal(item.plan, "Free");
    assert.equal(item.syncGithub, true);
    const before = calls;
    await discovery.scanPlugins(notify, false, request);
    assert.equal(calls, before);
    const limited = async () => new Response(null, { status: 403, headers: { "x-ratelimit-remaining": "0" } });
    await assert.rejects(catalog.syncReleases(item, notify, limited), /request limit/);
    assert.match(discovery.discoveryStatus().plugins[0].releaseError, /request limit/);
    store.db.prepare("UPDATE github_checks SET checked=? WHERE product=?")
        .run(new Date(Date.now() - 61 * 60000).toISOString(), item.id);
    await catalog.syncDue(notify, async () => Response.json([]));
    assert.equal(discovery.discoveryStatus().plugins[0].releaseError, undefined);
    const original = catalog.products().filter(p => p.id !== item.id);
    catalog.saveCatalog([...original, { ...item, name: "Edited", plan: "Pro", archived: true }], notify);
    await discovery.scanPlugins(notify, true, request);
    assert.equal(discovery.discoveryStatus().plugins[0].status, "Archived");
    assert.equal(catalog.products().at(-1)?.name, "Edited");
    catalog.saveCatalog(original, notify);
    await discovery.scanPlugins(notify, true, request);
    assert.equal(discovery.discoveryStatus().plugins[0].status, "Removed");
    assert.deepEqual(catalog.products(), original);
    await call(route, { enabled: false }, true, "PUT");
});
test("private scans use authenticated GitHub API reads, exclude source and preserve private release edits", async () => {
    const route = "github/plugins/private";
    assert.equal((await call(route, { request: true }, false)).status, 401);
    const owner = discovery.discoveryStatus().owner;
    const repo = owner + "/premium-plugin";
    const request = async (url, init) => {
        assert.equal(new URL(String(url)).origin, "https://api.github.com");
        assert.equal(init?.redirect, "error");
        const headers = new Headers(init?.headers);
        assert.equal(headers.get("Authorization"), "Bearer test-access-only");
        const path = new URL(String(url)).pathname;
        if (path === "/user")
            return Response.json({ login: owner });
        if (path === "/user/repos") {
            const item = { id: 191, full_name: repo, private: true, size: 5, language: "PHP" };
            return Response.json([item, { ...item, full_name: "another-owner/plugin" }, { ...item, private: false },
                { ...item, fork: true }, { ...item, archived: true }]);
        }
        if (path.endsWith("/contents/"))
            return Response.json([{ name: "main.php", size: 200, type: "file" }]);
        if (path.endsWith("/main.php")) {
            assert.equal(headers.get("Accept"), "application/vnd.github.raw+json");
            return new Response("<?php\n * Plugin Name: Private plugin\n * Version: 1.2\n */\n// private source marker");
        }
        assert.equal(path, "/repos/" + repo + "/releases");
        const release = { id: 18, tag_name: "v1.2", published_at: "2026-01-01", body: "Private notes", assets: [{ download_count: 3 }] };
        return Response.json([release, { ...release, draft: true }, { ...release, prerelease: true }]);
    };
    const report = await (0, githubPlugins_1.readHostedPlugins)(owner, "test-access-only", request);
    assert.equal(report.plugins.length, 1);
    assert.equal(report.plugins[0].releases.length, 1);
    assert.doesNotMatch(JSON.stringify(report), /test-access-only|private source marker/);
    assert.equal((await call(route, { plugins: [{ ...report.plugins[0], repo: "another-owner/demo" }], failed: false })).status, 400);
    const queued = await call(route, { request: true });
    assert.equal((await queued.json()).privateRequested, true);
    assert.equal((await call(route, report)).status, 200);
    const status = discovery.discoveryStatus();
    assert.equal(status.privateRequested, false);
    assert.ok(status.plugins.find(p => p.repo === repo)?.private);
    const items = catalog.products();
    const item = items.find(p => p.githubRepoId === 191);
    assert.equal(item.githubPrivate, true);
    assert.equal(item.plan, "Pro");
    assert.equal(item.releases[0].edition, "Pro");
    assert.equal(item.releases[0].version, "1.2");
    assert.equal(catalog.githubStatus(item)?.downloads, 3);
    const check = await call("updates/check", { productId: item.id, edition: "Free", version: "1" }, false);
    assert.equal(check.status, 404);
    item.releases[0].notes = "Manual notes";
    catalog.saveCatalog(items, () => { });
    await call(route, report);
    assert.deepEqual(catalog.products(), items);
    item.plan = "Free";
    item.releases[0].edition = "Free";
    catalog.saveCatalog(items, () => { });
    await call(route, report);
    assert.deepEqual(catalog.products(), items);
    await assert.rejects((0, githubPlugins_1.readHostedPlugins)("different", "test-access-only", request), /Wrong GitHub account/);
    const access = "github/plugins/access";
    const credential = "github_pat_" + "fixture".repeat(5);
    const connect = (token, admin = true) => call(access, { token }, admin, "PUT");
    assert.equal((await connect(credential, false)).status, 401);
    assert.equal((await connect("classic")).status, 400);
    const original = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
        if (new URL(String(url)).hostname !== "api.github.com")
            return original(url, init);
        if (new Headers(init?.headers).get("Authorization") !== "Bearer " + credential)
            return new Response(null, { status: 401 });
        return request(url, { ...init, headers: { ...init?.headers, Authorization: "Bearer test-access-only" } });
    };
    try {
        assert.equal((await connect(credential)).status, 200);
        assert.equal(discovery.discoveryStatus().privateSource, "server");
        assert.equal((await connect(credential + "expired")).status, 422);
        const stored = store.db.prepare("SELECT sealed FROM github_access").get();
        assert.ok(!Buffer.from(stored.sealed).includes(credential));
        assert.ok(!JSON.stringify(store.getAll()).includes(credential));
        const hosted = await (await call(route, { request: true })).text();
        assert.ok(!hosted.includes(credential));
        assert.equal(JSON.parse(hosted).privateError, "");
        assert.equal((await call(access, { disconnect: true }, true, "PUT")).status, 200);
        assert.equal(discovery.discoveryStatus().privateSource, "desktop");
        assert.equal(store.db.prepare("SELECT * FROM github_access").get(), undefined);
    }
    finally {
        globalThis.fetch = original;
    }
});
