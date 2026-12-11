"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const fs = require("node:fs/promises");
const path = require("node:path");
const renderer_update_1 = require("../renderer-update");
const TEXT_FILE = /\.(?:html|js|css|svg|json|txt|webmanifest)$/i;
async function fileEntry(buildDir, name) {
    const filename = path.join(buildDir, name);
    let bytes = await fs.readFile(filename);
    if (TEXT_FILE.test(name)) {
        // Git publishes generated text files with LF even when built on Windows.
        const normalized = Buffer.from(bytes.toString("utf8").replace(/\r\n/g, "\n"));
        if (!bytes.equals(normalized))
            await fs.writeFile(filename, normalized);
        bytes = normalized;
    }
    return { name, size: bytes.length, hash: (0, renderer_update_1.sha256)(bytes) };
}
async function buildManifest() {
    const buildDir = path.resolve("build");
    const manifestPath = path.join(buildDir, renderer_update_1.MANIFEST);
    const entries = await fs.readdir(buildDir, { recursive: true, withFileTypes: true });
    const names = entries.filter((entry) => entry.isFile())
        .map((entry) => path.relative(buildDir, path.join(entry.parentPath ?? entry.path, entry.name)).split(path.sep).join("/"))
        .filter((name) => name !== renderer_update_1.MANIFEST && renderer_update_1.RENDERER_FILE.test(name))
        .sort();
    const files = await Promise.all(names.map((name) => fileEntry(buildDir, name)));
    const content = `${JSON.stringify({ version: 1, files }, null, 2)}\n`;
    (0, renderer_update_1.manifestFiles)(content);
    await fs.writeFile(manifestPath, content);
}
buildManifest().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
