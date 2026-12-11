import fs = require("node:fs/promises");
import path = require("node:path");
import { MANIFEST, RENDERER_FILE, manifestFiles, sha256 } from "../renderer-update";

const TEXT_FILE = /\.(?:html|js|css|svg|json|txt|webmanifest)$/i;

async function fileEntry(buildDir: string, name: string) {
  const filename = path.join(buildDir, name);
  let bytes = await fs.readFile(filename);
  if (TEXT_FILE.test(name)) {
    // Git publishes generated text files with LF even when built on Windows.
    const normalized = Buffer.from(bytes.toString("utf8").replace(/\r\n/g, "\n"));
    if (!bytes.equals(normalized)) await fs.writeFile(filename, normalized);
    bytes = normalized;
  }
  return { name, size: bytes.length, hash: sha256(bytes) };
}

async function buildManifest() {
  const buildDir = path.resolve("build");
  const manifestPath = path.join(buildDir, MANIFEST);
  const entries = await fs.readdir(buildDir, { recursive: true, withFileTypes: true });
  const names = entries.filter((entry) => entry.isFile())
    .map((entry) => path.relative(buildDir, path.join(entry.parentPath ?? entry.path, entry.name)).split(path.sep).join("/"))
    .filter((name) => name !== MANIFEST && RENDERER_FILE.test(name))
    .sort();
  const files = await Promise.all(names.map((name) => fileEntry(buildDir, name)));
  const content = `${JSON.stringify({ version: 1, files }, null, 2)}\n`;
  manifestFiles(content);
  await fs.writeFile(manifestPath, content);
}

buildManifest().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
