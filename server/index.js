"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.app = void 0;
exports.start = start;
const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const store = require("./store");
const auth = require("./auth");
const imap = require("./imap-service");
const reminders = require("./reminders");
const reminder_cron_token_1 = require("./reminder-cron-token");
const licenses_1 = require("./licenses");
const distribution_1 = require("./distribution");
const catalog_1 = require("./catalog");
const pluginDiscovery_1 = require("./pluginDiscovery");
const products_1 = require("../shared/products");
const projectIcons_1 = require("./projectIcons");
// Hostinger's proxy expects port 3000 when it does not inject PORT.
const PORT = Number(process.env.PORT || 3000);
const APP_NAME_HEADER = "WorkflowY API";
const app = express();
exports.app = app;
app.disable("x-powered-by");
app.use(["/api/licenses", "/api/updates", "/api/project-icons"], express.json({ limit: "4kb" }));
app.use("/api/github/plugins", express.json({ limit: "3mb" }));
// Snippet libraries and full-store imports can be large.
app.use(express.json({ limit: "80mb" }));
app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method === "GET" && req.path.startsWith("/api/")) {
        res.setHeader("Cache-Control", "no-store");
    }
    next();
});
// Cross-origin support for the Electron desktop app syncing with this API.
// Set WIZARD_ALLOWED_ORIGIN to a comma-separated origin list (or "*") to enable.
const ALLOWED_ORIGINS = String(process.env.WIZARD_ALLOWED_ORIGIN || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && ALLOWED_ORIGINS.length && (ALLOWED_ORIGINS.includes("*") || ALLOWED_ORIGINS.includes(origin))) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
        res.setHeader("Access-Control-Max-Age", "600");
    }
    if (req.method === "OPTIONS") {
        res.status(204).end();
        return;
    }
    next();
});
function clientIp(req) {
    return String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket?.remoteAddress || "unknown";
}
// ---------- auth ----------
app.get("/api/bootstrap", (req, res) => {
    res.setHeader("X-Workflow-Release", "sqlite-v1");
    if (!auth.verifyRequest(req)) {
        return res.json({ authenticated: false, needsSetup: !auth.credentialsExist() });
    }
    if (auth.requireAuth(req, res))
        res.json({ authenticated: true, ...store.changesSince(req.query.since) });
});
app.get("/api/session", (req, res) => {
    res.json({ authenticated: auth.verifyRequest(req), needsSetup: !auth.credentialsExist() });
});
app.post("/api/setup", (req, res) => {
    try {
        if (auth.credentialsExist())
            return res.status(409).json({ error: "Login already configured." });
        const result = auth.createCredentials(req.body?.username, req.body?.password);
        auth.setSessionCookie(req, res);
        res.json({ ok: true, username: result.username, token: auth.issueToken() });
    }
    catch (error) {
        res.status(400).json({ error: error instanceof Error ? error.message : "Request failed." });
    }
});
app.post("/api/login", (req, res) => {
    const ip = clientIp(req);
    if (auth.isRateLimited(ip)) {
        return res.status(429).json({ error: "Too many attempts. Try again in 15 minutes." });
    }
    try {
        const result = auth.verifyCredentials(req.body?.username, req.body?.password);
        auth.clearFailedLogins(ip);
        auth.setSessionCookie(req, res);
        res.json({ ok: true, username: result.username, token: auth.issueToken() });
    }
    catch (error) {
        auth.recordFailedLogin(ip);
        res.status(401).json({ error: error instanceof Error ? error.message : "Request failed." });
    }
});
app.post("/api/logout", (req, res) => {
    auth.clearSessionCookie(req, res);
    res.json({ ok: true });
});
const updateRequests = new Map();
app.post(["/api/updates/check", "/api/updates/download", "/api/licenses/verify"], (req, res, next) => {
    const ip = clientIp(req);
    const now = Date.now();
    let window = updateRequests.get(ip);
    if (!window || now >= window.reset) {
        if (updateRequests.size >= 4096)
            updateRequests.delete(updateRequests.keys().next().value);
        window = { count: 0, reset: now + 60000 };
        updateRequests.set(ip, window);
    }
    if (++window.count > 120)
        return res.status(429).json({ error: "Try again in one minute." });
    next();
});
app.use("/api/licenses", (0, licenses_1.licenseRegistry)(store.db));
app.use("/api/updates", (0, distribution_1.distribution)(broadcastDataChanged));
app.use("/api/github/plugins", (0, pluginDiscovery_1.pluginDiscovery)(broadcastDataChanged, () => broadcastEvent("scan-private", {})));
app.post("/api/project-icons", async (req, res) => {
    if (!auth.requireAuth(req, res))
        return;
    res.json(await (0, projectIcons_1.projectIcons)(req.body?.host));
});
async function refreshGitHub() {
    if (auth.credentialsExist()) {
        await (0, pluginDiscovery_1.scanPlugins)(broadcastDataChanged);
        await (0, pluginDiscovery_1.scanHostedPrivate)(broadcastDataChanged);
    }
    await (0, catalog_1.syncDue)(broadcastDataChanged);
}
// ---------- data sync (last-write-wins) ----------
app.get("/api/data", (req, res) => {
    if (!auth.requireAuth(req, res))
        return;
    res.json(typeof req.query.since === "string" ? store.changesSince(req.query.since) : store.getAll());
});
app.put("/api/data", (req, res) => {
    if (!auth.requireAuth(req, res))
        return;
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
    if (!entries.length)
        return res.status(400).json({ error: "entries[] required" });
    const before = store.cursor();
    const results = store.mergeEntries(entries);
    const cursor = store.cursor();
    const clientId = typeof req.body?.clientId === "string" ? req.body.clientId.slice(0, 64) : "";
    if (cursor !== before)
        broadcastEvent("data-changed", { clientId, cursor });
    if (clientId) {
        for (const result of Object.values(results)) {
            if (result.accepted)
                delete result.value;
        }
    }
    res.json({ results, before, cursor });
    if (results[products_1.PRODUCTS_KEY]?.accepted && cursor !== before)
        void (0, catalog_1.syncDue)(broadcastDataChanged).catch(() => { });
});
// ---------- live updates (SSE) ----------
const sseClients = new Set();
function broadcastEvent(name, payload) {
    for (const res of sseClients) {
        try {
            res.write(`event: ${name}\ndata: ${JSON.stringify(payload)}\n\n`);
        }
        catch { }
    }
}
function broadcastDataChanged() {
    broadcastEvent("data-changed", {});
}
// EventSource cannot send an Authorization header, so the Electron desktop app
// passes its bearer token as a query parameter; the web app relies on the cookie.
app.get("/api/events", (req, res) => {
    const queryToken = typeof req.query.token === "string" ? req.query.token : "";
    const authorized = queryToken
        ? auth.verifyToken(queryToken) !== null
        : auth.verifyRequest(req);
    if (!authorized)
        return res.status(401).json({ error: "Not signed in." });
    res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-store",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
    });
    res.write("event: revision\ndata: " + JSON.stringify({ cursor: store.cursor() }) + "\n\n");
    sseClients.add(res);
    // Comment ping keeps proxies from idling the connection out.
    const heartbeat = setInterval(() => {
        try {
            res.write(": ping\n\n");
        }
        catch { }
    }, 25_000);
    req.on("close", () => {
        clearInterval(heartbeat);
        sseClients.delete(res);
    });
});
// ---------- deadline reminders + web push ----------
app.get("/api/push/config", (req, res) => {
    if (!auth.requireAuth(req, res))
        return;
    res.json({ publicKey: reminders.publicKey() });
});
app.post("/api/push/subscribe", (req, res) => {
    if (!auth.requireAuth(req, res))
        return;
    try {
        res.json(reminders.addSub(req.body));
    }
    catch (error) {
        res.status(400).json({ error: error instanceof Error ? error.message : "Request failed." });
    }
});
app.post("/api/push/unsubscribe", (req, res) => {
    if (!auth.requireAuth(req, res))
        return;
    const endpoint = typeof req.body?.endpoint === "string" ? req.body.endpoint : "";
    if (endpoint)
        reminders.removeSub(endpoint);
    res.json({ ok: true });
});
app.get("/api/notifications", (req, res) => {
    if (!auth.requireAuth(req, res))
        return;
    res.json({ notifications: reminders.listNotifications() });
});
app.post("/api/notifications/read", (req, res) => {
    if (!auth.requireAuth(req, res))
        return;
    reminders.markAllRead();
    res.json({ ok: true });
});
// Temporary: fires a test reminder through the real pipeline (record + push + SSE).
app.post("/api/notifications/test", async (req, res) => {
    if (!auth.requireAuth(req, res))
        return;
    try {
        const notification = await reminders.sendTestNotification(broadcastEvent);
        res.json({ ok: true, notification });
    }
    catch (error) {
        console.error("[server] test notification failed:", String(error));
        res.status(500).json({ error: "Test notification failed." });
    }
});
app.delete("/api/notifications/:id", (req, res) => {
    if (!auth.requireAuth(req, res))
        return;
    reminders.deleteNotification(String(req.params.id));
    res.json({ ok: true });
});
app.delete("/api/notifications", (req, res) => {
    if (!auth.requireAuth(req, res))
        return;
    reminders.clearNotifications();
    res.json({ ok: true });
});
function cronSecretMatches(req, configured) {
    const authorization = String(req.headers.authorization || "");
    const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    const configuredBytes = Buffer.from(configured);
    const suppliedBytes = Buffer.from(supplied);
    if (!configured || configuredBytes.length !== suppliedBytes.length)
        return false;
    return crypto.timingSafeEqual(configuredBytes, suppliedBytes);
}
app.post("/api/internal/reminders/scan", async (req, res) => {
    try {
        const configured = (0, reminder_cron_token_1.getReminderCronToken)();
        if (!configured)
            return res.status(503).json({ error: "Reminder cron is not configured." });
        if (!cronSecretMatches(req, configured))
            return res.status(401).json({ error: "Invalid cron credentials." });
        const scan = await reminders.scanNow(broadcastEvent);
        await refreshGitHub();
        res.json({ ok: true, ...scan });
    }
    catch (error) {
        console.error("[server] cron reminder scan failed:", String(error));
        res.status(500).json({ error: "Reminder scan failed." });
    }
});
app.get("/api/data/export", (req, res) => {
    if (!auth.requireAuth(req, res))
        return;
    const payload = { exportedAt: new Date().toISOString(), app: APP_NAME_HEADER, keys: store.getAll() };
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Content-Disposition", `attachment; filename="wizard-backup-${new Date().toISOString().slice(0, 10)}.json"`);
    res.send(JSON.stringify(payload, null, 2));
});
app.post("/api/data/import", (req, res) => {
    if (!auth.requireAuth(req, res))
        return;
    try {
        const mode = req.body?.mode === "replace" ? "replace" : "merge";
        const imported = store.importStore(req.body?.keys || req.body, mode);
        broadcastDataChanged();
        res.json({ ok: true, mode, keyCount: Object.keys(imported).length });
    }
    catch (error) {
        res.status(400).json({ error: error instanceof Error ? error.message : "Request failed." });
    }
});
// ---------- imap ----------
app.post("/api/imap/test", async (req, res) => {
    if (!auth.requireAuth(req, res))
        return;
    try {
        res.json(await imap.testConnection(req.body));
    }
    catch (error) {
        res.status(400).json({ error: error instanceof Error ? error.message : "Request failed." });
    }
});
// Keep job receipts briefly so a proxy timeout or missed progress event cannot
// turn a completed transfer into a second submission. Never retain the request.
const jobs = new Map();
for (const [route, run] of Object.entries({
    start: imap.runMigration, export: imap.exportBackup, import: imap.importBackup,
})) {
    app.post("/api/imap/" + route, async (req, res) => {
        if (!auth.requireAuth(req, res))
            return;
        if (req.query.async !== "1") {
            try {
                return res.json(await run(req.body));
            }
            catch (error) {
                return res.status(400).json({ error: error instanceof Error ? error.message : "Request failed." });
            }
        }
        const jobId = crypto.randomUUID();
        jobs.set(jobId, { running: true });
        run(req.body).then(result => jobs.set(jobId, { result }), error => jobs.set(jobId, { error: error instanceof Error ? error.message : "Request failed." })).finally(() => setTimeout(() => jobs.delete(jobId), 15 * 60000).unref());
        res.status(202).json({ jobId });
    });
}
app.get("/api/imap/jobs/:id", (req, res) => {
    if (!auth.requireAuth(req, res))
        return;
    const job = jobs.get(req.params.id);
    if (!job)
        return res.status(404).json({ error: "Transfer status expired. Check your mailbox before retrying." });
    res.json(job);
});
app.post("/api/imap/pause", (req, res) => {
    if (!auth.requireAuth(req, res))
        return;
    imap.pause();
    res.json({ ok: true });
});
app.post("/api/imap/resume", (req, res) => {
    if (!auth.requireAuth(req, res))
        return;
    imap.resume();
    res.json({ ok: true });
});
app.post("/api/imap/cancel", (req, res) => {
    if (!auth.requireAuth(req, res))
        return;
    imap.cancel();
    res.json({ ok: true });
});
app.get("/api/imap/backups", (req, res) => {
    if (!auth.requireAuth(req, res))
        return;
    res.json(imap.listBackups());
});
app.get("/api/imap/progress", (req, res) => {
    if (!auth.requireAuth(req, res))
        return;
    res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-store",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
    });
    res.write(": connected\n\n");
    const send = (update) => {
        try {
            res.write(`data: ${JSON.stringify(update)}\n\n`);
        }
        catch { }
    };
    const unsubscribe = imap.subscribe(send);
    const keepAlive = setInterval(() => {
        try {
            res.write(": ping\n\n");
        }
        catch { }
    }, 25000);
    req.on("close", () => {
        clearInterval(keepAlive);
        unsubscribe();
    });
});
// ---------- static app + SPA fallback ----------
const staticDir = process.env.WIZARD_STATIC_DIR
    // Prefer the published web build over the portable copy.
    || ["build", "app-build"].map((dir) => path.join(__dirname, "..", dir)).find((dir) => fs.existsSync(path.join(dir, "index.html")))
    || path.join(__dirname, "..", "build");
app.use(express.static(staticDir, {
    setHeaders(res, file) {
        const hashed = path.relative(staticDir, file).startsWith("assets" + path.sep);
        res.setHeader("Cache-Control", hashed ? "public, max-age=31536000, immutable" : "no-cache");
    },
}));
app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api/") || req.path.startsWith("/assets/"))
        return next();
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(path.join(staticDir, "index.html"));
});
app.use((req, res) => {
    res.status(404).json({ error: "Not found" });
});
// eslint-disable-next-line no-unused-vars
app.use((error, req, res, next) => {
    if (error.type === "entity.parse.failed" || error.type === "entity.too.large") {
        res.status(error.type === "entity.parse.failed" ? 400 : 413).json({ error: "Invalid request body." });
        return;
    }
    console.error("[server]", error);
    if (res.headersSent)
        return;
    res.status(500).json({ error: "Server error" });
});
function start() {
    reminders.startScheduler(broadcastEvent);
    const sync = () => refreshGitHub().catch(() => console.warn("Could not check GitHub releases."));
    setInterval(sync, 10 * 60_000).unref();
    void sync();
    return app.listen(PORT, () => {
        console.log(`${APP_NAME_HEADER} listening on port ${PORT}`);
        console.log(`Serving static build from ${staticDir}`);
    });
}
if (process.env.WIZARD_TEST_APP !== "1")
    start();
