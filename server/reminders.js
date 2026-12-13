"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.publicKey = publicKey;
exports.listNotifications = listNotifications;
exports.markAllRead = markAllRead;
exports.deleteNotification = deleteNotification;
exports.clearNotifications = clearNotifications;
exports.sendTestNotification = sendTestNotification;
exports.addSub = addSub;
exports.removeSub = removeSub;
exports.startScheduler = startScheduler;
exports.scanNow = scanNow;
exports._collectDue = collectDue;
exports._createOccurrenceId = createOccurrenceId;
const notes_1 = require("../shared/notes");
// Deadline reminders: watches the synced stores for items whose due time
// has arrived, records a notification per due item, fires Web Push to every
// subscribed device (phones via the PWA service worker), and hands fresh
// notifications to the caller so they can be broadcast over SSE to any open
// app instance (web + Electron desktop toast).
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const store = require("./store");
const paymentModel_1 = require("../shared/paymentModel");
const data_dir_1 = require("./data-dir");
const catalog_1 = require("./catalog");
const TODOS_KEY = "wizard-schedules-todo-items";
const PROJECTS_KEY = "wizard-schedules";
const NOTIFICATIONS_FILE = path.join(data_dir_1.DATA_DIR, "notifications.json");
const SENT_FILE = path.join(data_dir_1.DATA_DIR, "reminders-sent.json");
const SUBS_FILE = path.join(data_dir_1.DATA_DIR, "push-subscriptions.json");
const EXPIRED_SUBS_FILE = path.join(data_dir_1.DATA_DIR, "expired-push-subscriptions.json");
const VAPID_FILE = path.join(data_dir_1.DATA_DIR, "vapid.json");
const MAX_NOTIFICATIONS = 200;
const MAX_EXPIRED_SUBSCRIPTIONS = 200;
const LATE_THRESHOLD_MS = 90_000;
// web-push is loaded lazily so the server still boots if the dependency is
// missing; only actual push delivery degrades.
let webpush = null;
let webpushTried = false;
function getWebPush() {
    if (webpushTried)
        return webpush;
    webpushTried = true;
    try {
        webpush = require("web-push");
        if (webpush)
            webpush.setVapidDetails("mailto:workflowy@abdom.me", getVapidKeys().publicKey, getVapidKeys().privateKey);
    }
    catch (error) {
        console.error("[reminders] web-push unavailable:", String(error));
    }
    return webpush;
}
const cache = new Map();
function readJson(file, fallback) {
    try {
        const stat = fs.statSync(file, { throwIfNoEntry: false });
        if (!stat)
            return fallback;
        const previous = cache.get(file);
        if (previous && previous.mtime === stat.mtimeMs && previous.ino === stat.ino) {
            return structuredClone(previous.data);
        }
        const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
        if (parsed && typeof parsed === "object") {
            cache.set(file, { mtime: stat.mtimeMs, ino: stat.ino, data: structuredClone(parsed) });
        }
        return parsed === null || typeof parsed !== "object" ? fallback : parsed;
    }
    catch {
        return fallback;
    }
}
function writeJson(file, value) {
    fs.mkdirSync(data_dir_1.DATA_DIR, { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2), "utf8");
    fs.renameSync(tmp, file);
    cache.delete(file);
}
// ---------- VAPID keys ----------
function getVapidKeys() {
    const existing = readJson(VAPID_FILE, null);
    if (existing?.publicKey && existing?.privateKey)
        return existing;
    const generated = require("web-push").generateVAPIDKeys();
    writeJson(VAPID_FILE, generated);
    return generated;
}
function publicKey() {
    try {
        return getVapidKeys().publicKey;
    }
    catch {
        return null;
    }
}
// ---------- notifications (server-side, shared by every device) ----------
function listNotifications() {
    const list = readJson(NOTIFICATIONS_FILE, []);
    return Array.isArray(list) ? list : [];
}
function saveNotifications(list) {
    writeJson(NOTIFICATIONS_FILE, list.slice(0, MAX_NOTIFICATIONS));
}
function addNotification(notification) {
    const list = listNotifications();
    list.unshift(notification);
    saveNotifications(list);
    return notification;
}
function markAllRead() {
    const list = listNotifications().map((n) => ({ ...n, read: true }));
    saveNotifications(list);
    return list;
}
function deleteNotification(id) {
    saveNotifications(listNotifications().filter((n) => n.id !== id));
}
function clearNotifications() {
    saveNotifications([]);
}
// Temporary helper for trying the reminder pipeline end to end: records a
// test notification, pushes it to subscribed devices, and returns it so the
// caller can broadcast it over SSE.
async function sendTestNotification(broadcast) {
    const notification = {
        id: `ntf-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`,
        todoId: "",
        text: "Test reminder — this is how a due-task alert looks.",
        category: "General",
        dueAt: new Date().toISOString(),
        sentAt: new Date().toISOString(),
        read: false,
        test: true,
    };
    addNotification(notification);
    // Capture per-device delivery outcomes so the response can prove whether a
    // missed alert stopped at the server->Google hop or on the phone itself.
    const deliveries = await sendPush({
        title: "WorkflowY — task due",
        body: notification.text,
        tag: notification.id,
        notification,
    });
    try {
        broadcast?.("notification", notification);
    }
    catch { }
    return { ...notification, deliveries };
}
// ---------- push subscriptions ----------
function listSubs() {
    const subs = readJson(SUBS_FILE, []);
    return Array.isArray(subs) ? subs : [];
}
function subscriptionFingerprint(endpoint) {
    return crypto.createHash("sha256").update(String(endpoint)).digest("hex");
}
function listExpiredSubFingerprints() {
    const fingerprints = readJson(EXPIRED_SUBS_FILE, []);
    return Array.isArray(fingerprints) ? fingerprints : [];
}
function markSubExpired(endpoint) {
    const fingerprint = subscriptionFingerprint(endpoint);
    const fingerprints = listExpiredSubFingerprints().filter((item) => item !== fingerprint);
    fingerprints.unshift(fingerprint);
    writeJson(EXPIRED_SUBS_FILE, fingerprints.slice(0, MAX_EXPIRED_SUBSCRIPTIONS));
}
function addSub(sub) {
    const endpoint = String(sub?.endpoint || "");
    if (!endpoint)
        throw new Error("Subscription endpoint required.");
    if (listExpiredSubFingerprints().includes(subscriptionFingerprint(endpoint))) {
        return { ok: false, renewRequired: true };
    }
    const subs = listSubs().filter((item) => item.endpoint !== endpoint);
    subs.push(sub);
    writeJson(SUBS_FILE, subs);
    return { ok: true, renewRequired: false };
}
function removeSub(endpoint) {
    writeJson(SUBS_FILE, listSubs().filter((sub) => sub.endpoint !== endpoint));
}
// Push options tuned for delivery while the phone is LOCKED:
// - high urgency: FCM/GCM deliver low-urgency pushes only during maintenance
//   windows, sometimes hours later or never on dozed devices.
// - TTL 12h: default TTL is days; a stale "task due" alert is worthless.
// web-push overwrites a raw Urgency header with its own urgency option.
const PUSH_OPTIONS = { TTL: 43200, urgency: "high" };
async function sendPush(payload) {
    const push = getWebPush();
    if (!push)
        return [];
    const body = JSON.stringify(payload);
    // Per-subscription outcomes so the test pipeline can prove where a reminder
    // stopped: server -> FCM hop status for every registered device.
    const deliveries = await Promise.all(listSubs().map(async (sub) => {
        const short = sub.endpoint.slice(-10);
        // One quick retry covers transient radio/gateway hiccups (429/5xx),
        // which otherwise silently swallow the reminder on locked phones.
        for (let attempt = 1; attempt <= 2; attempt += 1) {
            try {
                await push.sendNotification(sub, body, PUSH_OPTIONS);
                return { endpoint: short, ok: true, status: 201 };
            }
            catch (error) {
                const status = error instanceof Error && "statusCode" in error ? Number(error.statusCode) : undefined;
                // 404/410: the subscription expired on this device — drop it.
                if (status === 404 || status === 410) {
                    try {
                        removeSub(sub.endpoint);
                        markSubExpired(sub.endpoint);
                    }
                    catch { }
                    return { endpoint: short, ok: false, status: status || 0, expired: true };
                }
                const retryable = attempt === 1 && (status == null || status === 429 || status >= 500);
                if (!retryable) {
                    console.error("[reminders] push failed:", error instanceof Error ? error.message : error);
                    return { endpoint: short, ok: false, status: status || 0 };
                }
                await new Promise((resolve) => setTimeout(resolve, 1000));
            }
        }
    }));
    return deliveries;
}
// ---------- due-item scan ----------
const REPEAT_STEPS = new Set(["30min", "daily", "weekly", "monthly"]);
function readItems(key) {
    const raw = store.get(key)?.value;
    try {
        const items = JSON.parse(String(raw));
        return Array.isArray(items) ? items : [];
    }
    catch {
        return [];
    }
}
function* reminderItems(stores) {
    for (const license of (0, catalog_1.renewals)()) {
        const id = "renewal-" + license.id + "-" + license.expires;
        const payment = stores[paymentModel_1.PAYMENTS_KEY].find(entry => entry?.renewalId === id);
        if (payment && (payment.dueAt || (0, paymentModel_1.balanceCents)(payment) <= 0))
            continue;
        const due = new Date(license.expires + "T09:00:00Z");
        due.setUTCDate(due.getUTCDate() - 7);
        if (Date.now() > Date.parse(license.expires + "T23:59:59.999Z"))
            continue;
        const item = { dueAt: due.toISOString(), repeat: "" };
        yield { key: paymentModel_1.PAYMENTS_KEY, item, id, text: `Renewal · ${license.customer} — ${license.name} expires ${license.expires}` };
    }
    for (const todo of stores[TODOS_KEY]) {
        if (todo && !todo.done && todo.text) {
            yield { key: TODOS_KEY, item: todo, id: todo.id, text: (0, notes_1.notePlainText)(String(todo.text)) || todo.text };
        }
    }
    for (const entry of stores[paymentModel_1.PAYMENTS_KEY]) {
        if (!entry?.dueAt || !Array.isArray(entry.history) || !((0, paymentModel_1.balanceCents)(entry) > 0))
            continue;
        const type = entry.kind === "collaborator"
            ? ((0, paymentModel_1.isIncoming)(entry) ? "Collect from collaborator" : "Pay collaborator")
            : `${paymentModel_1.PAYMENT_TYPES[entry.kind]?.label || "Payment"} · ${(0, paymentModel_1.isIncoming)(entry) ? "To receive" : "To pay"}`;
        yield { key: paymentModel_1.PAYMENTS_KEY, item: entry, id: entry.id, text: `${type} · ${entry.person} — ${entry.text}` };
    }
    const rate = Number(store.get("wizard-schedules-usd-egp-rate")?.value);
    for (const site of stores[PROJECTS_KEY]) {
        if (!site?.paymentReminder?.dueAt)
            continue;
        const summary = (0, paymentModel_1.getPaymentSummary)(site, rate);
        if (!summary.effectivePaid && summary.priceValue > 0) {
            yield { key: PROJECTS_KEY, item: site.paymentReminder, id: `project-payment-${site.id}`, text: `Project payment · ${site.name}` };
        }
    }
}
// Server-side memory of each repeating todo's rule. A device that saves a
// stale copy of a task WITHOUT the repeat field must not silently turn a
// repeating reminder into a one-shot — the server remembers.
const REPEAT_RULES_FILE = path.join(data_dir_1.DATA_DIR, "repeat-rules.json");
function readRepeatRules() {
    const rules = readJson(REPEAT_RULES_FILE, {});
    return rules && typeof rules === "object" && !Array.isArray(rules) ? rules : {};
}
function rememberRepeatRule(todo) {
    if (REPEAT_STEPS.has(todo?.repeat)) {
        return { todoId: String(todo.id), repeat: todo.repeat };
    }
    return null;
}
function createOccurrenceId(todoId, dueAt) {
    const fingerprint = crypto.createHash("sha256").update(`${todoId}\0${dueAt}`).digest("hex").slice(0, 20);
    return `ntf-${fingerprint}`;
}
// Pushes a repeating deadline forward until it lands in the future.
function advanceRepeat(iso, repeat, now) {
    const next = new Date(iso);
    let guard = 0;
    while (next.getTime() <= now && guard < 10000) {
        if (repeat === "30min")
            next.setMinutes(next.getMinutes() + 30);
        else if (repeat === "daily")
            next.setDate(next.getDate() + 1);
        else if (repeat === "weekly")
            next.setDate(next.getDate() + 7);
        else
            next.setMonth(next.getMonth() + 1);
        guard += 1;
    }
    return next;
}
function collectDue() {
    const now = Date.now();
    const stores = {
        [TODOS_KEY]: readItems(TODOS_KEY),
        [paymentModel_1.PAYMENTS_KEY]: readItems(paymentModel_1.PAYMENTS_KEY),
        [PROJECTS_KEY]: readItems(PROJECTS_KEY),
    };
    const sent = readJson(SENT_FILE, {});
    const recorded = listNotifications();
    const rules = readRepeatRules();
    let rulesChanged = false;
    const sentNext = {};
    const fresh = [];
    const changed = new Set();
    for (const { key, item: todo, id, text } of reminderItems(stores)) {
        if (!todo.dueAt)
            continue;
        const todoId = String(id);
        const hasRepeatField = key !== TODOS_KEY || Object.prototype.hasOwnProperty.call(todo, "repeat");
        const learned = key === TODOS_KEY && rememberRepeatRule(todo);
        if (learned && rules[learned.todoId] !== learned.repeat) {
            rules[learned.todoId] = learned.repeat;
            rulesChanged = true;
        }
        else if (hasRepeatField && !learned && rules[todoId]) {
            // A present-but-empty repeat field is an intentional "No repeat" choice.
            delete rules[todoId];
            rulesChanged = true;
        }
        const dueMs = Date.parse(todo.dueAt);
        if (!Number.isFinite(dueMs) || dueMs > now)
            continue;
        // Only legacy/stale payloads that omit the field may inherit the remembered
        // rule. Current clients send repeat: "" when the user disables repeating.
        const repeat = REPEAT_STEPS.has(todo.repeat)
            ? todo.repeat
            : !hasRepeatField
                ? rules[todoId] || null
                : null;
        if (repeat) {
            todo.repeat = repeat; // heal the synced store too
            changed.add(key);
        }
        // Re-arm when the due time was edited after a reminder already fired.
        // Repeating exception: a past-due match can also be a STALE CLIENT ECHO
        // (a device saved its old copy over the server's rolled-forward deadline).
        // Re-advance instead of going dormant so repeats self-heal.
        if (sent[todoId]?.dueAt === todo.dueAt) {
            if (REPEAT_STEPS.has(todo.repeat) && dueMs <= now) {
                const healed = advanceRepeat(todo.dueAt, todo.repeat, now);
                if (healed.getTime() > dueMs) {
                    todo.dueAt = healed.toISOString();
                    changed.add(key);
                }
            }
            else {
                sentNext[todoId] = sent[todoId];
            }
            continue;
        }
        // Hard guard against repeat alerts: if a notification for this exact
        // deadline was already recorded, never fire it again (protects against
        // sent-file hiccups spamming devices every scan).
        if (recorded.some((n) => (n.paymentId || n.todoId) === todoId && n.dueAt === todo.dueAt)) {
            sentNext[todoId] = { dueAt: todo.dueAt, sentAt: sent[todoId]?.sentAt || new Date().toISOString() };
            continue;
        }
        const notification = {
            id: createOccurrenceId(todoId, todo.dueAt),
            ...(key === TODOS_KEY ? { todoId } : { paymentId: todoId }),
            text: String(text),
            category: key === TODOS_KEY ? String(todo.category || "General") : "Payments",
            dueAt: todo.dueAt,
            sentAt: new Date().toISOString(),
            lateByMs: Math.max(0, now - dueMs),
            late: now - dueMs >= LATE_THRESHOLD_MS,
            read: false,
        };
        sentNext[todoId] = { dueAt: todo.dueAt, sentAt: notification.sentAt };
        addNotification(notification);
        fresh.push(notification);
        // Repeating task: roll the deadline forward in the synced store so it
        // fires again at its next occurrence instead of going stale.
        if (REPEAT_STEPS.has(todo.repeat)) {
            const next = advanceRepeat(todo.dueAt, todo.repeat, now);
            if (next.getTime() > dueMs) {
                todo.dueAt = next.toISOString();
                changed.add(key);
            }
        }
    }
    let rescheduled = false;
    for (const key of changed) {
        try {
            const currentUpdatedAt = Number(store.get(key)?.updatedAt) || 0;
            const results = store.mergeEntries([{
                    key,
                    value: JSON.stringify(stores[key]),
                    updatedAt: Math.max(Date.now(), currentUpdatedAt + 1),
                }]);
            if (results[key]?.accepted)
                rescheduled = true;
        }
        catch (error) {
            console.error("[reminders] failed to reschedule reminder:", String(error));
        }
    }
    if (rulesChanged)
        writeJson(REPEAT_RULES_FILE, rules);
    if (JSON.stringify(sent) !== JSON.stringify(sentNext))
        writeJson(SENT_FILE, sentNext);
    return { fresh, rescheduled };
}
let activeScan = null;
function startScheduler(broadcast) {
    const scan = () => {
        scanNow(broadcast).catch((error) => {
            console.error("[reminders] scan failed:", String(error));
        });
    };
    setInterval(scan, 15_000).unref?.();
    setImmediate(scan);
}
function scanNow(broadcast) {
    if (activeScan)
        return activeScan;
    activeScan = runScan(broadcast).finally(() => {
        activeScan = null;
    });
    return activeScan;
}
async function runScan(broadcast) {
    const result = collectDue();
    const deliveries = [];
    // Await delivery so a push that is still mid-flight when the process gets
    // recycled still resolves instead of being cut off.
    for (const notification of result.fresh) {
        deliveries.push(...await sendPush({
            title: notification.late ? "WorkflowY — late reminder" : notification.paymentId ? "WorkflowY — payment reminder" : "WorkflowY — task due",
            body: notification.text,
            tag: notification.id,
            notification,
        }));
        try {
            broadcast?.("notification", notification);
        }
        catch { }
    }
    // Nudge open devices to pull the rolled-forward repeating deadlines.
    if (result.rescheduled) {
        try {
            broadcast?.("data-changed", {});
        }
        catch { }
    }
    return {
        notificationsCreated: result.fresh.length,
        rescheduled: result.rescheduled,
        deliveries,
    };
}
