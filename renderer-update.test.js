"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { MANIFEST, sha256, updateRenderer } = require("./renderer-update");
const newAssets = {
    "static/js/main.new.js": "console.log('new renderer')",
    "index.html": '<script src="./static/js/main.new.js"></script>',
};
async function existingRenderer(t) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "workflowy-renderer-test-"));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    await fs.writeFile(path.join(dir, "index.html"), "previous renderer");
    return dir;
}
function releaseResponse({ assets = newAssets, unpublished, modifyFile } = {}) {
    const manifest = JSON.stringify({ version: 1, files: Object.entries(assets).map(([name, content]) => ({
            name,
            size: Buffer.byteLength(content),
            hash: sha256(content),
        })) });
    return async (url) => {
        if (url.pathname.endsWith(`/${MANIFEST}`)) {
            return new Response(unpublished && url.hostname === "raw.githubusercontent.com" ? "different build" : manifest);
        }
        const name = url.pathname.split("/build/").at(-1);
        const body = modifyFile && name in modifyFile ? modifyFile[name] : assets[name];
        return new Response(body, { status: body === null ? 404 : 200 });
    };
}
test("a published renderer installs beside the running renderer's existing assets", async (t) => {
    const dir = await existingRenderer(t);
    await fs.mkdir(path.join(dir, "static/js"), { recursive: true });
    await fs.writeFile(path.join(dir, "static/js/main.old.js"), "old script");
    assert.equal(await updateRenderer(dir, releaseResponse()), true);
    for (const [name, content] of Object.entries(newAssets)) {
        assert.equal(await fs.readFile(path.join(dir, name), "utf8"), content);
    }
    assert.equal(await fs.readFile(path.join(dir, "static/js/main.old.js"), "utf8"), "old script");
    assert.equal(await updateRenderer(dir, releaseResponse()), false);
    await fs.writeFile(path.join(dir, "index.html"), "bundled renderer from a portable reinstall");
    assert.equal(await updateRenderer(dir, releaseResponse()), true);
    assert.equal(await fs.readFile(path.join(dir, "index.html"), "utf8"), newAssets["index.html"]);
});
for (const [scenario, fetchFile, error] of [
    ["offline", async () => { throw new Error("offline"); }, /offline/],
    ["missing asset", releaseResponse({ modifyFile: { "index.html": null } }), /download failed \(404\)/],
    ["modified asset", releaseResponse({ modifyFile: { "index.html": newAssets["index.html"].replace("new.js", "bad.js") } }), /integrity/],
    ["unpublished manifest", releaseResponse({ unpublished: true }), /does not match/],
    ["unsafe path", releaseResponse({ assets: { ...newAssets, "../outside.js": "outside" } }), /Invalid desktop renderer file entry/],
]) {
    test(`${scenario} leaves the previous renderer intact`, async (t) => {
        const dir = await existingRenderer(t);
        await assert.rejects(updateRenderer(dir, fetchFile), error);
        assert.equal(await fs.readFile(path.join(dir, "index.html"), "utf8"), "previous renderer");
        assert.deepEqual(await fs.readdir(dir), ["index.html"]);
    });
}
