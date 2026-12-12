import { lookup } from "node:dns";
import { get } from "node:https";
import type { IncomingMessage } from "node:http";
import { Parser } from "htmlparser2";
import { parse } from "ipaddr.js";
import { projectHost } from "../shared/projectHost";

const cache = new Map<string, { expires: number; result: Promise<string[]> }>();

function siteLink(value: string, page: URL) {
  if (!value || value.length > 2048) return;
  const url = URL.parse(value, page.href);
  if (!url || url.protocol !== "https:" || url.username || url.password || url.port ||
      url.hostname.replace(/^www\./, "") !== page.hostname.replace(/^www\./, "")) return;
  return url;
}

export function declaredIcons(html: string, page: URL) {
  const icons = new Map<string, number>();
  let head = true;
  new Parser({
    onclosetag(name) { if (name === "head") head = false; },
    onopentag(name, attrs) {
      if (name === "body") head = false;
      if (!head || name !== "link" || icons.size >= 24) return;
      const rel = (attrs.rel || "").toLowerCase().split(/\s+/);
      if (!rel.some(token => ["icon", "apple-touch-icon", "apple-touch-icon-precomposed"].includes(token))) return;
      const icon = siteLink(attrs.href, page);
      if (!icon) return;
      const size = parseInt(attrs.sizes, 10);
      const crisp = size >= 48 && size <= 256 || attrs.type === "image/svg+xml";
      icons.set(icon.href, (crisp ? 2 : 0) + Number(rel.includes("icon")));
    },
  }).end(html);
  return [...icons].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([href]) => href);
}

function homepage(page: URL, signal: AbortSignal) {
  return new Promise<IncomingMessage>((resolve, reject) => {
    get(page, {
      signal, agent: false, family: 4,
      headers: { Accept: "text/html", "User-Agent": "WorkflowY/1.0 (project icons)" },
      // Validate the actual connection address on every hop, without a second DNS lookup.
      lookup(host, _options, done) {
        lookup(host, { family: 4 }, (error, address) => {
          if (error || parse(address).range() !== "unicast") return done(error || new Error("Non-public address"), "", 4);
          done(null, address, 4);
        });
      },
    }, resolve).on("error", reject);
  });
}

async function discover(host: string) {
  let page = new URL("https://" + host);
  if (page.hostname !== host) return [];
  const signal = AbortSignal.timeout(5000);
  for (let hop = 0; hop <= 3; hop++) {
    const response = await homepage(page, signal);
    try {
      if (response.headers.location && [301, 302, 303, 307, 308].includes(response.statusCode!)) {
        const next = siteLink(response.headers.location, page);
        if (!next) return [];
        page = next;
        continue;
      }
      if (response.statusCode !== 200 || !/^text\/html\b/i.test(response.headers["content-type"] || "")) return [];
      let html = "";
      response.setEncoding("utf8");
      for await (const chunk of response) {
        const offset = Math.max(0, html.length - 8);
        html += chunk;
        if (html.length >= 256 * 1024 || /<\/head>/i.test(html.slice(offset))) break;
      }
      return declaredIcons(html, page);
    } finally { response.destroy(); }
  }
  return [];
}

export function projectIcons(value: unknown) {
  const host = typeof value === "string" && projectHost(value);
  if (!host) return [];
  const cached = cache.get(host);
  if (cached && cached.expires > Date.now()) return cached.result;
  if (cache.size >= 256) cache.delete(cache.keys().next().value!);
  const item = { expires: Date.now() + 300_000, result: discover(host).catch(() => []) };
  cache.set(host, item);
  void item.result.then(icons => { if (icons.length) item.expires = Date.now() + 86400_000; });
  return item.result;
}
