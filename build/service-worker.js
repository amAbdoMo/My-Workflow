"use strict";
const worker = self;
// WorkflowY — app-shell service worker.
// Static shell: cache-first. Navigations: network-first with cache fallback (offline).
// API requests: never cached.
const CACHE = "workflowy-shell-v10";
const BADGE = "/workflowy-badge-v4.png?v=2"; // solid logo-tile glyph (knocked-out check + sparkle); omitting it makes Android show a generic bell
const LATE_THRESHOLD_MS = 90_000;
const NETWORK_FIRST_ASSETS = new Set([
    "/manifest.json",
    "/favicon.ico",
    "/workflowy-icon-192.png",
    "/workflowy-icon-512.png",
    "/workflowy-maskable-192.png",
    "/workflowy-maskable-512.png",
    "/workflowy-notif-icon.png",
    "/workflowy-badge-v4.png",
]);
worker.addEventListener("install", () => {
    worker.skipWaiting();
});
worker.addEventListener("activate", (event) => {
    event.waitUntil((async () => {
        const names = await caches.keys();
        await Promise.all(names.filter((name) => name.startsWith("workflowy-shell-") && name !== CACHE).map((name) => caches.delete(name)));
        await worker.clients.claim();
    })());
});
// ---------- deadline reminders (Web Push) ----------
function formatDelay(milliseconds) {
    const minutes = Math.max(1, Math.round(milliseconds / 60_000));
    if (minutes < 60)
        return `${minutes}m`;
    const hours = Math.round(minutes / 60);
    return hours < 24 ? `${hours}h` : `${Math.round(hours / 24)}d`;
}
worker.addEventListener("push", (event) => {
    // Parse defensively: a malformed payload must never stop the notification
    // from showing (an empty waitUntil here is what makes pushes vanish while
    // the phone is locked).
    let title = "WorkflowY";
    // Monochrome badge is REQUIRED: without it Android shows a generic bell
    // icon in the status bar (tested on Samsung A56 / Chrome — the color-logo
    // promotion trick does not work for web push there).
    const options = {
        body: "A to-do item is due.",
        icon: "/workflowy-icon-192.png",
        badge: BADGE,
        data: { url: "/" },
    };
    try {
        if (event.data) {
            let payload = null;
            try {
                payload = event.data.json();
            }
            catch {
                const text = event.data.text();
                if (text)
                    options.body = text;
            }
            if (payload && typeof payload === "object") {
                title = String(payload.title || title);
                if (payload.body)
                    options.body = String(payload.body);
                if (payload.tag)
                    options.tag = String(payload.tag);
                const notification = payload.notification;
                const dueMs = Date.parse(notification?.dueAt);
                const deliveryDelay = Number.isFinite(dueMs) ? Math.max(0, Date.now() - dueMs) : 0;
                const lateByMs = Math.max(Number(notification?.lateByMs) || 0, deliveryDelay);
                if (notification?.late || lateByMs >= LATE_THRESHOLD_MS) {
                    title = "WorkflowY — late reminder";
                    options.body = `Late by ${formatDelay(lateByMs)} — ${options.body}`;
                }
                if (Number.isFinite(dueMs))
                    options.timestamp = dueMs;
                options.data = {
                    url: "/",
                    notificationId: String(notification?.id || payload.tag || ""),
                    todoId: String(notification?.todoId || ""),
                    dueAt: String(notification?.dueAt || ""),
                };
            }
        }
    }
    catch { }
    event.waitUntil(worker.registration.showNotification(title, options).catch((error) => {
        console.error("[notifications] could not display push notification:", error);
    }));
});
worker.addEventListener("notificationclick", (event) => {
    event.notification.close();
    event.waitUntil((async () => {
        const clientList = await worker.clients.matchAll({ type: "window", includeUncontrolled: true });
        for (const client of clientList) {
            if ("focus" in client)
                return client.focus();
        }
        return worker.clients.openWindow((event.notification.data && event.notification.data.url) || "/");
    })());
});
worker.addEventListener("fetch", (event) => {
    const request = event.request;
    if (request.method !== "GET")
        return;
    const url = new URL(request.url);
    if (url.origin !== worker.location.origin)
        return; // cross-origin: leave to the browser
    if (url.pathname.startsWith("/api/") || url.pathname === "/desktop-renderer.json")
        return; // live data only
    if (request.mode === "navigate") {
        event.respondWith(fetch(request)
            .then((response) => {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => { });
            return response;
        })
            .catch(() => caches.match(request).then((hit) => hit || caches.match("/")).then(response => response || Response.error())));
        return;
    }
    // Branding metadata must not remain stuck behind a previous installed-PWA cache.
    if (NETWORK_FIRST_ASSETS.has(url.pathname)) {
        event.respondWith(fetch(request, { cache: "no-cache" })
            .then((response) => {
            if (response.ok && response.type === "basic") {
                const copy = response.clone();
                caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => { });
            }
            return response;
        })
            .catch(async () => await caches.match(request) || Response.error()));
        return;
    }
    event.respondWith(caches.match(request).then((hit) => hit ||
        fetch(request).then((response) => {
            if (response.ok && response.type === "basic") {
                const copy = response.clone();
                caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => { });
            }
            return response;
        })));
});
