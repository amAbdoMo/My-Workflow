interface Asset { name: string; size: number; hash: string }
type Download = (url: URL, options: RequestInit & { cache?: "no-store" }) => Promise<Response>;
import { createHash } from "node:crypto";
import fs = require("node:fs/promises");
import path = require("node:path");

const MANIFEST = "desktop-renderer.json";
const WEBSITE = "https://workflow.abdom.me/";
const PUBLISHED_BUILD = "https://raw.githubusercontent.com/amAbdoMo/My-Workflow/refs/heads/main/build/";
const MAX_FILE_SIZE = 16 * 1024 * 1024;
const MAX_BUILD_SIZE = 64 * 1024 * 1024;
const MAX_MANIFEST_SIZE = 64 * 1024;
const RENDERER_FILE = /^(?:[a-z0-9][\w.-]*\/)*[a-z0-9][\w.-]*\.(?:html|js|css|png|ico|svg|woff2?|jpe?g|webp|gif|avif|ttf|otf|wasm|json|txt|webmanifest)$/i;

function sha256(bytes: string | Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

async function readFileIfPresent(filename: string) {
  try {
    return await fs.readFile(filename);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }
}

function manifestFiles(bytes: string | Buffer): Asset[] {
  const { version, files } = JSON.parse(String(bytes));
  if (version !== 1 || !Array.isArray(files) || files.length > 200) {
    throw new Error("Unsupported desktop renderer manifest");
  }
  const names = new Set();
  let totalSize = 0;
  for (const { name, size, hash } of files) {
    const lowerName = typeof name === "string" && name.toLowerCase();
    if (!lowerName || lowerName === MANIFEST || !RENDERER_FILE.test(name) || names.has(lowerName)
      || !Number.isSafeInteger(size) || size < 0 || size > MAX_FILE_SIZE
      || typeof hash !== "string" || !/^[a-f0-9]{64}$/.test(hash)) {
      throw new Error("Invalid desktop renderer file entry");
    }
    names.add(lowerName);
    totalSize += size;
  }
  if (!files.some(({ name }) => name === "index.html") || totalSize > MAX_BUILD_SIZE) {
    throw new Error("Invalid desktop renderer size or missing entry point");
  }
  return files;
}

async function download(fetchFile: Download, url: URL, maxSize: number) {
  const response = await fetchFile(url, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok || !response.body) throw new Error(`Renderer download failed (${response.status}): ${url.pathname}`);
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, size);
      size += value.length;
      if (size > maxSize) throw new Error(`Renderer download exceeded expected size: ${url.pathname}`);
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

async function stageRendererFiles(buildDir: string, stageDir: string, files: Asset[], fetchFile: Download) {
  const changedFiles = [];
  for (const { name, size, hash } of files) {
    const installed = await readFileIfPresent(path.join(buildDir, name));
    const alreadyInstalled = installed && sha256(installed) === hash;
    if (name !== "index.html" && alreadyInstalled) continue;
    const url = new URL(name, PUBLISHED_BUILD);
    url.searchParams.set("release", hash);
    const bytes = alreadyInstalled ? installed : await download(fetchFile, url, size);
    if (bytes.length !== size || sha256(bytes) !== hash) {
      throw new Error(`Renderer download failed integrity verification: ${name}`);
    }
    const staged = path.join(stageDir, name);
    await fs.mkdir(path.dirname(staged), { recursive: true });
    await fs.writeFile(staged, bytes);
    changedFiles.push(name);
  }
  return changedFiles;
}

async function updateRenderer(buildDir: string, fetchFile: Download = globalThis.fetch) {
  const liveUrl = new URL(MANIFEST, WEBSITE);
  liveUrl.searchParams.set("check", String(Date.now()));
  const live = await download(fetchFile, liveUrl, MAX_MANIFEST_SIZE);
  const files = manifestFiles(live);
  const previous = await readFileIfPresent(path.join(buildDir, MANIFEST));
  if (previous?.equals(live)) {
    const index = await readFileIfPresent(path.join(buildDir, "index.html"));
    const entry = files.find(({ name }) => name === "index.html");
    if (index && entry && sha256(index) === entry.hash) return false;
  }

  const upstream = new URL(MANIFEST, PUBLISHED_BUILD);
  upstream.searchParams.set("release", sha256(live));
  const published = await download(fetchFile, upstream, MAX_MANIFEST_SIZE);
  if (!live.equals(published)) throw new Error("Website renderer does not match the published GitHub build");

  const stageDir = await fs.mkdtemp(path.join(buildDir, ".workflowy-update-"));
  try {
    const changed = await stageRendererFiles(buildDir, stageDir, files, fetchFile);
    for (const name of changed.filter((name) => name !== "index.html")) {
      await fs.mkdir(path.dirname(path.join(buildDir, name)), { recursive: true });
      await fs.rename(path.join(stageDir, name), path.join(buildDir, name));
    }
    // Keep the current renderer usable until all new asset files are in place.
    await fs.writeFile(path.join(stageDir, MANIFEST), live);
    await fs.rename(path.join(stageDir, "index.html"), path.join(buildDir, "index.html"));
    await fs.rename(path.join(stageDir, MANIFEST), path.join(buildDir, MANIFEST));
    return true;
  } finally {
    await fs.rm(stageDir, { force: true, recursive: true });
  }
}

export { MANIFEST, RENDERER_FILE, manifestFiles, sha256, updateRenderer };
