import type { PrivatePlugin, PrivateScan } from "./products";

export interface Repository {
  id: number; full_name: string; fork: boolean; archived: boolean; private: boolean;
  disabled: boolean; language: string | null; topics?: string[]; pushed_at: string; size: number;
}
interface Header { name: string; version: string; summary: string }

export async function header(response: Response): Promise<Header | undefined> {
  const reader = response.body?.getReader();
  if (!reader) return;
  const bytes = new Uint8Array(8192);
  let length = 0;
  try {
    while (length < bytes.length) {
      const chunk = await reader.read();
      if (chunk.done) break;
      const slice = chunk.value.subarray(0, bytes.length - length);
      bytes.set(slice, length);
      length += slice.length;
    }
  } finally { await reader.cancel(); }
  const lines = new TextDecoder().decode(bytes.subarray(0, length)).split(/[\r\n]+/);
  const field = (name: string) => {
    const prefix = new RegExp("^[\\t /*#@]*" + name + "\\s*:", "i");
    return lines.find(line => prefix.test(line))?.replace(prefix, "").replace(/\s*\*\/.*$/, "").trim() || "";
  };
  const name = field("Plugin Name").slice(0, 100);
  if (name) return { name, version: field("Version").slice(0, 50), summary: field("Description").slice(0, 200) };
}

type Read = (path: string, raw?: boolean) => Promise<Response>;
interface GitRelease {
  id: number; draft: boolean; prerelease: boolean; tag_name: string; published_at: string;
  body: string | null; assets: { download_count: number }[];
}

async function plugin(repo: Repository, read: Read): Promise<PrivatePlugin | undefined> {
  const base = "/repos/" + repo.full_name;
  const files = await (await read(base + "/contents/")).json() as { name: string; type: string; size: number }[];
  const php = files.filter(f => f.type === "file" && f.size && /\.php$/i.test(f.name) && !/^uninstall\.php$/i.test(f.name));
  for (const file of php.slice(0, 12)) {
    const info = await header(await read(base + "/contents/" + encodeURIComponent(file.name), true));
    if (!info) continue;
    const releases: PrivatePlugin["releases"] = [];
    for (let page = 1; page <= 5; page++) {
      const batch = await (await read(base + "/releases?per_page=100&page=" + page)).json() as GitRelease[];
      for (const r of batch) {
        if (r.draft || r.prerelease || !r.published_at || !r.tag_name?.trim()) continue;
        releases.push({ id: r.id, version: r.tag_name.trim().slice(0, 128), date: r.published_at.slice(0, 10),
          notes: (r.body || "").slice(0, 16000), downloads: r.assets.reduce((sum, a) => sum + a.download_count, 0) });
      }
      if (batch.length < 100) break;
    }
    return { ...info, repo: repo.full_name, id: repo.id, releases };
  }
}

export async function readPrivatePlugins(owner: string, read: Read): Promise<PrivateScan> {
  const plugins: PrivatePlugin[] = [];
  let failed = false;
  const viewer = await (await read("/user")).json() as { login: string };
  if (viewer.login.toLowerCase() !== owner.toLowerCase()) throw new Error("Wrong GitHub account.");
  for (let page = 1; page <= 5; page++) {
    const result = await read("/user/repos?visibility=private&affiliation=owner&sort=pushed&per_page=100&page=" + page);
    const batch = await result.json() as Repository[];
    for (const repo of batch) {
      if (!repo.private || repo.fork || repo.archived || repo.disabled || !repo.size ||
          !/^[\w-]+\/[\w.-]+$/.test(repo.full_name) || repo.full_name.split("/")[0].toLowerCase() !== owner.toLowerCase()) continue;
      if (repo.language !== "PHP" && !/wordpress|plugin|\bwp[-_]/i.test([repo.full_name, ...(repo.topics ?? [])].join(" "))) continue;
      try {
        const item = await plugin(repo, read);
        if (item) plugins.push(item);
      } catch { failed = true; }
    }
    if (batch.length < 100) break;
  }
  return { plugins, failed };
}

export function readHostedPlugins(owner: string, token: string, request = fetch) {
  return readPrivatePlugins(owner, async (path, raw) => {
    const response = await request("https://api.github.com" + path, {
      redirect: "error", signal: AbortSignal.timeout(15000),
      headers: { Authorization: "Bearer " + token, "User-Agent": "WorkflowY",
        Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json" },
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error("GitHub request failed.");
    }
    return response;
  });
}

// Use the signed-in CLI only for these fixed read operations. Its credentials never cross IPC.
export async function readDesktopPlugins() {
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const { join } = await import("node:path");
  const gh = join(process.env.ProgramFiles!, "GitHub CLI", "gh.exe");
  return readPrivatePlugins("amAbdoMo", async (path, raw) => {
    const args = ["api", "--hostname", "github.com", "--method", "GET", path];
    if (raw) args.push("-H", "Accept: application/vnd.github.raw+json");
    const { stdout } = await promisify(execFile)(gh, args, { windowsHide: true, timeout: 20000,
      maxBuffer: 12 * 1024 ** 2, env: { ...process.env, GH_PROMPT_DISABLED: "1" } });
    return new Response(stdout);
  });
}
