"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.declaredIcons = declaredIcons;
exports.projectIcons = projectIcons;
const node_dns_1 = require("node:dns");
const node_https_1 = require("node:https");
const htmlparser2_1 = require("htmlparser2");
const ipaddr_js_1 = require("ipaddr.js");
const projectHost_1 = require("../shared/projectHost");
const cache = new Map();
function siteLink(value, page) {
    if (!value || value.length > 2048)
        return;
    const url = URL.parse(value, page.href);
    if (!url || url.protocol !== "https:" || url.username || url.password || url.port ||
        url.hostname.replace(/^www\./, "") !== page.hostname.replace(/^www\./, ""))
        return;
    return url;
}
function declaredIcons(html, page) {
    const icons = new Map();
    let head = true;
    new htmlparser2_1.Parser({
        onclosetag(name) { if (name === "head")
            head = false; },
        onopentag(name, attrs) {
            if (name === "body")
                head = false;
            if (!head || name !== "link" || icons.size >= 24)
                return;
            const rel = (attrs.rel || "").toLowerCase().split(/\s+/);
            if (!rel.some(token => ["icon", "apple-touch-icon", "apple-touch-icon-precomposed"].includes(token)))
                return;
            const icon = siteLink(attrs.href, page);
            if (!icon)
                return;
            const size = parseInt(attrs.sizes, 10);
            const crisp = size >= 48 && size <= 256 || attrs.type === "image/svg+xml";
            icons.set(icon.href, (crisp ? 2 : 0) + Number(rel.includes("icon")));
        },
    }).end(html);
    return [...icons].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([href]) => href);
}
function homepage(page, signal) {
    return new Promise((resolve, reject) => {
        (0, node_https_1.get)(page, {
            signal, agent: false, family: 4,
            headers: { Accept: "text/html", "User-Agent": "WorkflowY/1.0 (project icons)" },
            // Validate the actual connection address on every hop, without a second DNS lookup.
            lookup(host, _options, done) {
                (0, node_dns_1.lookup)(host, { family: 4 }, (error, address) => {
                    if (error || (0, ipaddr_js_1.parse)(address).range() !== "unicast")
                        return done(error || new Error("Non-public address"), "", 4);
                    done(null, address, 4);
                });
            },
        }, resolve).on("error", reject);
    });
}
async function discover(host) {
    let page = new URL("https://" + host);
    if (page.hostname !== host)
        return [];
    const signal = AbortSignal.timeout(5000);
    for (let hop = 0; hop <= 3; hop++) {
        const response = await homepage(page, signal);
        try {
            if (response.headers.location && [301, 302, 303, 307, 308].includes(response.statusCode)) {
                const next = siteLink(response.headers.location, page);
                if (!next)
                    return [];
                page = next;
                continue;
            }
            if (response.statusCode !== 200 || !/^text\/html\b/i.test(response.headers["content-type"] || ""))
                return [];
            let html = "";
            response.setEncoding("utf8");
            for await (const chunk of response) {
                const offset = Math.max(0, html.length - 8);
                html += chunk;
                if (html.length >= 256 * 1024 || /<\/head>/i.test(html.slice(offset)))
                    break;
            }
            return declaredIcons(html, page);
        }
        finally {
            response.destroy();
        }
    }
    return [];
}
function projectIcons(value) {
    const host = typeof value === "string" && (0, projectHost_1.projectHost)(value);
    if (!host)
        return [];
    const cached = cache.get(host);
    if (cached && cached.expires > Date.now())
        return cached.result;
    if (cache.size >= 256)
        cache.delete(cache.keys().next().value);
    const item = { expires: Date.now() + 300_000, result: discover(host).catch(() => []) };
    cache.set(host, item);
    void item.result.then(icons => { if (icons.length)
        item.expires = Date.now() + 86400_000; });
    return item.result;
}
