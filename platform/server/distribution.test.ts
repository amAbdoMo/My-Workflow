import test = require("node:test");
import assert = require("node:assert/strict");
import fs = require("node:fs");
import path = require("node:path");
import os = require("node:os");
import { PRODUCTS_KEY, type Product } from "../shared/products";
import { dateUTC } from "./installations";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "workflowy-delivery-"));
process.env.WIZARD_DATA_DIR = dir;
process.env.WIZARD_TEST_APP = "1";
const store = require("./store") as typeof import("./store");
const { app } = require("./index") as typeof import("./index");
const catalog = require("./catalog") as typeof import("./catalog");
const token = require("./auth").issueToken();
const server = app.listen(0, "127.0.0.1");
test.before(async () => { if (!server.listening) await require("node:events").once(server, "listening"); });
test.after(() => {
  server.close();
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
const zip = Buffer.from("UEsDBBQAAAAAAOZujF3DdgvxBgAAAAYAAAAYAAAAc2FtcGxlLXBsdWdpbi9yZWFkbWUudHh0c2FtcGxlUEsBAhQAFAAAAAAA5m6MXcN2C/EGAAAABgAAABgAAAAAAAAAAAAAAIABAAAAAHNhbXBsZS1wbHVnaW4vcmVhZG1lLnR4dFBLBQYAAAAAAQABAEYAAAA8AAAAAAA=", "base64");
const product: Product = {
  id: "test", name: "Test", repo: "https://github.com/example/demo", syncGithub: true, kind: "Plugin",
  summary: "", plan: "Free + Pro", website: "", archived: false, releases: [
    { id: "pro", version: "1.2", date: "2026-01-01", edition: "Pro", notes: "", draft: false, url: "" },
    { id: "free", version: "1.0", date: "2026-01-01", edition: "Free", notes: "Custom", draft: false, url: "" },
  ]
};
store.mergeEntries([{ key: PRODUCTS_KEY, value: JSON.stringify([product]), updatedAt: Date.now() }]);
function call(route: string, data?: object, admin = true, method = data ? "POST" : "GET") {
  const base = "http://127.0.0.1:" + (server.address() as import("node:net").AddressInfo).port;
  return fetch(base + "/api/" + route, { method, headers: {
    "Content-Type": Buffer.isBuffer(data) ? "application/zip" : "application/json",
    Authorization: admin ? "Bearer " + token : "",
  }, body: Buffer.isBuffer(data) ? data : JSON.stringify(data) });
}

test("GitHub sync keeps manual notes, ignores prereleases and imports stable versions once", async () => {
  const git = async (url: string | URL | Request) => {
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
  const issued = await (await call("licenses/test", { customer: "Test", expires: "", seats: 1 })).json() as {key: string; license: { id: string }};
  const body = { productId: "test", edition: "Pro", key: issued.key, installation: "Example.COM", version: "1.2" };
  const check = (data: object) => call("updates/check", data, false);
  const download = () => call("updates/download", body, false);
  assert.equal((await check({ ...body, installation: "" })).status, 403);
  assert.equal((await (await check({ ...body, version: "1.0" })).json() as {update:boolean}).update, true);
  assert.equal((await check({ ...body, installation: "https://example.com/" })).status, 200);
  assert.equal((await check({ ...body, installation: "other.com" })).status, 403);
  assert.deepEqual(Buffer.from(await (await download()).arrayBuffer()), zip);
  const license = "licenses/test/" + issued.license.id;
  await call(license, { revoked: true }, true, "PUT");
  assert.equal((await download()).status, 403);
  await call(license, { revoked: false }, true, "PUT");
  await call(license, { release: "example.com" }, true, "PUT");
  assert.equal((await check({ ...body, installation: "other.com" })).status, 200);
  const stats = await (await call("updates/test")).json() as { active: number; downloads: number };
  assert.equal(stats.active, 1);
  assert.equal(stats.downloads, 1);
  await call("updates/test/pro/withdraw", {});
  assert.equal((await call("updates/download", { ...body, installation: "other.com" }, false)).status, 404);
  assert.equal((await call("updates/test/free/publish?edition=Free&version=1.0", zip)).status, 200);
  assert.equal((await call("updates/download", { productId: "test", edition: "Free", version: "1.0" }, false)).status, 200);
});

test("one renewal reminder per expiry and an extension removes it from the upcoming list", async () => {
  const reminders = require("./reminders") as typeof import("./reminders");
  await call("licenses/test", { customer: "Renew", expires: dateUTC(3), seats: 1 });
  const [entry] = catalog.renewals();
  assert.equal(entry.name, "Test");
  const result = reminders._collectDue();
  assert.equal(result.fresh.length, 1);
  assert.equal(result.fresh[0].paymentId, "renewal-" + entry.id + "-" + entry.expires);
  assert.equal(reminders._collectDue().fresh.length, 0);
  await call("licenses/test/" + entry.id, { expires: dateUTC(60) }, true, "PUT");
  assert.equal(catalog.renewals().length, 0);
});

test("a staged ZIP stays private until publication and follows the draft state", async () => {
  const draft = { ...product.releases[1], id: "private", version: "4.0", draft: true };
  function save(isDraft: boolean) {
    const items = catalog.products();
    items[0].releases = [{ ...draft, draft: isDraft }, ...items[0].releases.filter(r => r.id !== draft.id)];
    store.mergeEntries([{ key: PRODUCTS_KEY, value: JSON.stringify(items), updatedAt: Number(store.get(PRODUCTS_KEY)?.updatedAt) + 1 }]);
  }
  save(true);
  const path = "updates/test/private/publish?edition=Free&version=4.0";
  assert.equal((await call(path, zip)).status, 409);
  assert.equal((await call(path + "&draft=true", zip)).status, 200);
  const body = { productId: "test", edition: "Free", installation: "site.test", version: "4.0" };
  const download = () => call("updates/download", body, false);
  assert.equal((await download()).status, 404);
  const check = async () => await (await call("updates/check", { ...body, version: "1.0" }, false)).json() as { update: boolean };
  assert.equal((await check()).update, false);
  const stats = await (await call("updates/test")).json() as { checks: { edition: string }[] };
  assert.ok(stats.checks.some(c => c.edition === "Free"));
  save(false);
  assert.equal((await check()).update, true);
  assert.equal((await download()).status, 200);
  save(true);
  assert.equal((await download()).status, 404);
});
