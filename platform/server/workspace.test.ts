import test = require("node:test");
import assert = require("node:assert/strict");
import fs = require("node:fs");
import path = require("node:path");
import { declaredIcons, projectIcons } from "./projectIcons";
import { PRODUCTS_KEY } from "../shared/products";
import os = require("node:os");
const { execFileSync, spawnSync } = require("node:child_process") as typeof import("node:child_process");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "workflowy-test-"));
process.env.WIZARD_DATA_DIR = dir;
process.env.WIZARD_IMAP_BACKUP_DIR = path.join(dir, "imap-backups");
process.env.WIZARD_TEST_APP = "1";
const legacy = {
  "wizard-schedules": { value: "[]", updatedAt: 10 },
  "wizard-schedule-snippets": { value: JSON.stringify([{ title: "My snippet", content: "سلام" }]), updatedAt: 20 },
  "removed": { value: null, updatedAt: 30 },
};
const original = path.join(dir, "store.json");
fs.writeFileSync(original, JSON.stringify(legacy));
const store = require("./store") as typeof import("./store");

test.after(() => {
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("verified migration, atomic writes, deltas, stale edits and recovery", () => {
  const { file } = require("./workspace-backup").snapshotLegacyStore(dir);
  assert.deepEqual(fs.readFileSync(file), fs.readFileSync(original));
  assert.deepEqual(store.getAll(), legacy);
  const start = store.cursor();
  assert.deepEqual(store.changesSince(start).entries, {});
  const key = "wizard-schedules";
  assert.equal(store.mergeEntries([{ key, value: "[]", updatedAt: 99 }])[key].accepted, true);
  assert.equal(store.cursor(), start);
  assert.throws(() => store.mergeEntries([{ key, value: "oops" , updatedAt: 45 }, { key: "bad", value: null, updatedAt: Infinity }]));
  assert.equal(store.cursor(), start);
  const next = store.mergeEntries([{ key, value: "[1]", updatedAt: 100 }])[key];
  assert.equal(store.mergeEntries([{ key, value: "[2]", updatedAt: 5 }])[key].accepted, false);
  assert.deepEqual(store.changesSince(start).entries, { [key]: store.get(key) });
  assert.equal(store.get(key)?.value, "[1]");
  const before = store.cursor();
  store.mergeEntries([{ key, value: null, updatedAt: next.updatedAt + 1 }]);
  assert.equal(store.changesSince(before).entries[key].value, null);
  const restart = execFileSync(process.execPath, ["-e", 'console.log(JSON.stringify(require("./server/store").getAll()))']);
  assert.deepEqual(JSON.parse(String(restart)), store.getAll());
  const output = path.join(dir, "rollback.json");
  execFileSync(process.execPath, ["scripts/export-legacy-store.js", output]);
  assert.deepEqual(JSON.parse(fs.readFileSync(output, "utf8")), store.getAll());
  assert.deepEqual(JSON.parse(fs.readFileSync(original, "utf8")), legacy);
  store.importStore(legacy, "replace");
  assert.equal(store.changesSince(before).full, true);
  assert.deepEqual(store.getAll(), legacy);
});

test("damaged backup aborts migration before any rows are published", () => {
  const temp = fs.mkdtempSync(path.join(dir, "damaged-"));
  fs.copyFileSync(original, path.join(temp, "store.json"));
  const { file } = require("./workspace-backup").snapshotLegacyStore(temp);
  fs.writeFileSync(file, "{}");
  const run = () => spawnSync(process.execPath, ["-e", 'require("./server/store")'], {
    env: { ...process.env, WIZARD_DATA_DIR: temp }, encoding: "utf8",
  });
  assert.match(run().stderr, /backup verification failed/);
  fs.copyFileSync(original, file);
  assert.equal(run().status, 0);
});

test("icon discovery ranks WordPress icons and ignores unrelated or unsafe links", async () => {
  const page = new URL("https://shop.example.com/en/");
  const icons = declaredIcons(`<head>
    <link href="/logo.png" rel="shortcut icon" sizes="32x32">
    <LINK REL=ICON SIZES="192x192" HREF="/wp-content/icon.png?v=1&amp;size=192">
    <link rel="apple-touch-icon" href="apple.png">
    <link rel="icon" href="/logo.png">
    <link rel="icon" href="//other.example.com/icon.png">
    <link rel="icon" href="http://shop.example.com/insecure.png">
    <link rel="icon" href="https://shop.example.com:9000/icon.png">
    <link rel="icon" href="data:image/png;base64,placeholder">
    <link rel="stylesheet" href="/styles.css">
    <script>const text = '<link rel="icon" href="/script.png">'</script>
    </head><body><link rel="icon" href="/body.png"></body>`, page);
  assert.deepEqual(icons, [page.origin + "/wp-content/icon.png?v=1&size=192", page.origin + "/logo.png", page.href + "apple.png"]);
  for (const host of ["localhost", "10.0.0.1", "[::1]", "127.0x", "site.local", "bad.com/path", "a@b.com", "site.com:8080", null]) {
    assert.deepEqual(await projectIcons(host), []);
  }
});

test("bootstrap, old clients, cache policy and deferred IMAP result", async t => {
  const imap = require("./imap-service");
  let finish!: (value: { ok: boolean }) => void;
  imap.runMigration = () => new Promise(resolve => { finish = resolve; });
  const server = (require("./index") as typeof import("./index")).app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await require("node:events").once(server, "listening");
  const root = "http://127.0.0.1:" + (server.address() as import("node:net").AddressInfo).port;
  const call = (url: string, options?: RequestInit) => fetch(root + url, options);
  assert.equal((await (await call("/api/bootstrap")).json() as { authenticated: boolean }).authenticated, false);
  assert.equal((await call("/api/data?since=")).status, 401);
  const headers = { Authorization: "Bearer " + require("./auth").issueToken(), "Content-Type": "application/json" };
  assert.equal((await call("/api/project-icons", { method: "POST" })).status, 401);
  assert.deepEqual(await (await call("/api/project-icons", { method: "POST", headers, body: '{"host":"localhost"}' })).json(), []);
  const { entries, cursor } = await (await call("/api/bootstrap", { headers })).json() as ReturnType<typeof store.changesSince>;
  assert.deepEqual(entries, legacy);
  assert.deepEqual(await (await call("/api/data", { headers })).json(), legacy);
  const key = "wizard-schedules";
  const response = await call("/api/data", { method: "PUT", headers,
    body: JSON.stringify({ clientId: "test", entries: [{ key, updatedAt: 123, value: "[7]" }] }) });
  const receipt = await response.json() as { before: string; results: ReturnType<typeof store.mergeEntries> };
  assert.equal(receipt.before, cursor);
  assert.equal(receipt.results[key].value, undefined);
  const delta = await (await call("/api/data?since=" + cursor, { headers })).json() as ReturnType<typeof store.changesSince>;
  assert.equal(delta.full, false);
  assert.deepEqual(Object.keys(delta.entries), [key]);
  const job = await call("/api/imap/start?async=1", { method: "POST", headers, body: "{}" });
  assert.equal(job.status, 202);
  const path = "/api/imap/jobs/" + (await job.json() as { jobId: string }).jobId;
  assert.equal((await call(path)).status, 401);
  assert.equal((await (await call(path, { headers })).json() as { running?: boolean; result?: unknown }).running, true);
  finish({ ok: true });
  assert.deepEqual((await (await call(path, { headers })).json() as { running?: boolean; result?: unknown }).result, { ok: true });
  for (const file of ["/", "/desktop-renderer.json", "/service-worker.js"]) {
    assert.equal((await call(file)).headers.get("cache-control"), "no-cache");
  }
  assert.equal((await call("/assets/missing.js")).status, 404);
  const asset = (await (await call("/")).text()).match(/assets\/main-[\w-]+\.js/)![0];
  assert.match((await call("/" + asset)).headers.get("cache-control") || "", /immutable/);
});

test("product licenses stay out of sync and verify only for the intended product and validity period", async t => {
  const server = (require("./index") as typeof import("./index")).app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await require("node:events").once(server, "listening");
  const root = "http://127.0.0.1:" + (server.address() as import("node:net").AddressInfo).port + "/api/licenses/";
  const token = require("./auth").issueToken();
  const call = (url: string, method: string, body?: object, admin = true) => fetch(root + url, {
    method, headers: { "Content-Type": "application/json", Authorization: admin ? "Bearer " + token : "" },
    body: JSON.stringify(body),
  });
  const data = { customer: "Example customer", expires: "" };
  function switchPlan(plan: string) {
    const updatedAt = Number(store.get(PRODUCTS_KEY)?.updatedAt || 0) + 1;
    const result = store.mergeEntries([{ key: PRODUCTS_KEY, updatedAt, value: JSON.stringify([{ id: "app", plan, releases: [] }]) }]);
    assert.ok(result[PRODUCTS_KEY].accepted);
  }
  switchPlan("Pro");
  assert.equal((await call("app", "POST", data, false)).status, 401);
  assert.equal((await call("app", "GET", undefined, false)).status, 401);
  assert.equal((await call("app", "POST", { ...data, expires: "2020-01-01" })).status, 400);
  const response = await call("app", "POST", data);
  assert.equal(response.status, 201);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const { key, license } = await response.json() as { key: string; license: { id: string; suffix: string } };
  assert.equal(license.suffix, key.slice(-6));
  assert.doesNotMatch(JSON.stringify(store.getAll()), /Example customer/);
  assert.equal(JSON.stringify(store.db.prepare("SELECT * FROM product_licenses").all()).includes(key), false);
  assert.deepEqual(await (await call("app", "GET")).json(), [license]);
  const verify = async (productId: string, input = key) =>
    (await call("verify", "POST", { productId, key: input }, false)).json();
  assert.deepEqual(await verify("other"), { valid: false });
  assert.deepEqual(await verify("app", "bad"), { valid: false });
  assert.deepEqual(await verify("app"), { valid: true, expires: null });
  const url = "app/" + license.id;
  assert.equal((await call(url, "PUT", { revoked: true }, false)).status, 401);
  assert.equal((await call("other/" + license.id, "PUT", { revoked: true })).status, 404);
  await call(url, "PUT", { revoked: true });
  assert.deepEqual(await verify("app"), { valid: false });
  await call(url, "PUT", { revoked: false });
  store.db.prepare("UPDATE product_licenses SET expires=? WHERE id=?").run("2000-01-01", license.id);
  assert.deepEqual(await verify("app"), { valid: false });
  await call(url, "PUT", { expires: "2099-01-01" });
  assert.deepEqual(await verify("app"), { valid: true, expires: "2099-01-01" });
  switchPlan("Free");
  assert.deepEqual(await verify("app"), { valid: false });
  assert.deepEqual(await (await call("app", "GET")).json(), []);
  assert.equal((await call("app", "POST", data)).status, 409);
  assert.equal((await call(url, "PUT", { revoked: true })).status, 404);
  switchPlan("Free + Pro");
  assert.deepEqual(await verify("app"), { valid: true, expires: "2099-01-01" });
});

test("mail restoration orders numbered messages numerically", () => {
  const { compareMessageFiles } = require("../shared/mail") as typeof import("../shared/mail");
  assert.deepEqual(["10.eml", "2.eml", "1.eml"].sort(compareMessageFiles), ["1.eml", "2.eml", "10.eml"]);
});

test("mail restore follows the reviewed account order and cancels while paused", { timeout: 4000 }, async t => {
  const imap = require("./imap-service") as typeof import("./imap-service");
  const mail = require("../shared/mail") as typeof import("../shared/mail");
  const accounts = ["zed", "alice"];
  const root = path.join(dir, "imap-backups", "sample");
  for (const name of accounts) {
    fs.mkdirSync(path.join(root, name, "Inbox"), { recursive: true });
    fs.writeFileSync(path.join(root, name, "Inbox", "1.eml"), name);
  }
  fs.writeFileSync(path.join(root, "manifest.json"), JSON.stringify({ accounts, createdAt: "2026-01-01", total: 2 }));
  const copies: string[] = [];
  t.mock.method(mail, "createImapClient", (account: { user: string }) => ({
    connect: async () => {}, logout: async () => {},
    append: async (_folder: string, bytes: Buffer) => { copies.push(account.user + ":" + bytes.toString()); },
  }));
  t.mock.method(mail, "ensureTargetFolder", async () => {});
  t.mock.method(mail, "ensureConnected", async () => {});
  const pairs = ["first", "second"].map(user => ({ target: {
    user, pass: "test", host: "example.test", port: "993", secure: true, rejectUnauthorized: true,
  } }));
  await assert.rejects(imap.importBackup({ backupId: "sample", pairs: pairs.slice(0, 1) }), /do not match/);
  await imap.importBackup({ backupId: "sample", pairs });
  assert.deepEqual(copies, ["first:zed", "second:alice"]);

  const stop = imap.subscribe(event => {
    if (event.type !== "folder") return;
    imap.pause();
    setImmediate(() => imap.cancel());
  });
  t.after(stop);
  const result = await imap.importBackup({ backupId: "sample", pairs });
  assert.equal(result.ok, false);
  assert.equal(copies.length, 2);
});
