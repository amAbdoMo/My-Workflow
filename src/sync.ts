import { apiFetch, DEFAULT_REMOTE_BASE, getApiBase, getAuthQuery } from "./api";
import { PAYMENTS_KEY } from "../platform/shared/paymentModel";
import { INVOICE_PROFILE_KEY } from "./invoiceModel";
import { PRODUCTS_KEY, type PluginDiscovery } from "./productModel";

const META_KEY = "wizard-sync-meta";

export const SYNCED_KEYS = [
  "wizard-schedules",
  "deadline-os",
  "wizard-schedules-clients",
  "wizard-schedules-project-notes",
  "wizard-schedules-project-form-draft",
  "wizard-schedules-todo-items",
  PAYMENTS_KEY,
  INVOICE_PROFILE_KEY,
  PRODUCTS_KEY,
  "wizard-schedule-snippets",
  "wizard-schedules-theme",
  "deadline-os-theme",
  "wizard-schedules-unpaid-currency",
  "wizard-schedules-money-visible",
  "wizard-schedules-usd-egp-rate",
];

type Entry = { updatedAt: number; value: unknown };
type Changes = { cursor: string; full: boolean; entries: Record<string, Entry> };
type Bootstrap = ({ authenticated: true } & Changes) | { authenticated: false; needsSetup: boolean };
type Receipt = { results: Record<string, Entry & { accepted: boolean }>; before: string; cursor: string };

const CURSOR = "wizard-sync-cursor-v1";
const dirty = (key: string) => "wizard-pending:" + key;
const clientId = crypto.randomUUID?.() ?? Date.now() + "-" + Math.random();
const rawSet = Storage.prototype.setItem;
const rawRemove = Storage.prototype.removeItem;
let cursor = localStorage.getItem(CURSOR) || "";
let channel: EventSource | undefined;
let lifetime: AbortController | undefined;
let pushTimer: number | undefined;
let pullTimer: number | undefined;
let pushing = false;
let pulling = false;
let refreshAgain = false;

function timestamps(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(META_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

function remember(next: string) {
  localStorage.setItem(CURSOR, next);
  cursor = next;
}

function notify() {
  window.dispatchEvent(new CustomEvent("wizard-remote-sync"));
}

function apply(key: string, value: unknown) {
  const encoded = value == null ? null : typeof value === "string" ? value : JSON.stringify(value);
  if (localStorage.getItem(key) === encoded) return false;
  if (encoded === null) rawRemove.call(localStorage, key);
  else rawSet.call(localStorage, key, encoded);
  return true;
}

function queue(key: string) {
  const previous = Number(localStorage.getItem(dirty(key))) || timestamps()[key] || 0;
  localStorage.setItem(dirty(key), String(Math.max(Date.now(), previous + 1)));
  schedulePush();
}

export function trackOfflineEdits() {
  // On a fresh installation, offline defaults must not replace a real remote workspace.
  if (cursor) trackLocalEdits();
}

function trackLocalEdits() {
  if (Storage.prototype.setItem !== rawSet) return;
  Storage.prototype.setItem = function (key, value) {
    const track = this === localStorage && SYNCED_KEYS.includes(key) && this.getItem(key) !== String(value);
    rawSet.call(this, key, value);
    if (track) queue(key);
  };
  Storage.prototype.removeItem = function (key) {
    const track = this === localStorage && SYNCED_KEYS.includes(key) && this.getItem(key) !== null;
    rawRemove.call(this, key);
    if (track) queue(key);
  };
}

function schedulePush(delay = 800) {
  if (!lifetime || pushing || pushTimer !== undefined) return;
  pushTimer = window.setTimeout(() => {
    pushTimer = undefined;
    void push();
  }, delay);
}

let pendingPush: Promise<void> | undefined;
function push() {
  return pendingPush ??= sendChanges().finally(() => { pendingPush = undefined; });
}

// The ZIP endpoint checks the exact version and draft state in the synced catalog.
export async function syncProductChanges() {
  if (pendingPush) await pendingPush;
  if (localStorage.getItem(dirty(PRODUCTS_KEY))) await push();
  if (localStorage.getItem(dirty(PRODUCTS_KEY))) throw new Error("Waiting for sync. Check your connection and retry.");
}

async function sendChanges() {
  const session = lifetime;
  if (!session || pushing) return;
  const entries = SYNCED_KEYS.filter(key => localStorage.getItem(dirty(key))).map(key => ({
    key, value: localStorage.getItem(key), updatedAt: Number(localStorage.getItem(dirty(key))),
  }));
  if (!entries.length) return;
  pushing = true;
  let retry = false;
  try {
    const reply = await apiFetch<Receipt>("/api/data", { method: "PUT", body: { clientId, entries } });
    if (session.signal.aborted) return;
    const meta = timestamps();
    let changed = false;
    for (const { key, updatedAt } of entries) {
      const result = reply.results[key];
      if (!result) throw new Error("Missing sync acknowledgement");
      const pending = Number(localStorage.getItem(dirty(key)));
      if (pending !== updatedAt) {
        // A second edit may predate the server timestamp of our own first write.
        if (pending && result.accepted && pending <= result.updatedAt) {
          localStorage.setItem(dirty(key), String(result.updatedAt + 1));
        }
        continue;
      }
      if (!result.accepted && apply(key, result.value)) changed = true;
      meta[key] = result.updatedAt;
      localStorage.removeItem(dirty(key));
    }
    localStorage.setItem(META_KEY, JSON.stringify(meta));
    // Advance only when this batch follows our last read with no intervening writes.
    if (reply.before === cursor) remember(reply.cursor);
    else if (reply.cursor !== cursor) schedulePull();
    if (changed) notify();
  } catch {
    retry = true;
  } finally {
    pushing = false;
    if (refreshAgain && !pulling) {
      refreshAgain = false;
      schedulePull();
    }
    if (SYNCED_KEYS.some(key => localStorage.getItem(dirty(key)))) schedulePush(retry ? 15000 : 800);
  }
}

function merge({ full, entries, cursor: next }: Changes) {
  if (!next || !entries) throw new Error("Missing workspace response");
  const meta = timestamps();
  let changed = false;
  for (const key of SYNCED_KEYS) {
    if (localStorage.getItem(dirty(key))) continue;
    const entry = entries[key];
    if (entry) {
      if (!full && meta[key] >= entry.updatedAt) continue;
      if (apply(key, entry.value)) changed = true;
      meta[key] = entry.updatedAt;
    } else if (full && cursor) {
      // A restored backup has a different epoch and may omit previously synced keys.
      if (apply(key, null)) changed = true;
      delete meta[key];
    } else if (full && localStorage.getItem(key) !== null) {
      queue(key);
    }
  }
  localStorage.setItem(META_KEY, JSON.stringify(meta));
  remember(next);
  if (changed) notify();
}

export function bootstrap() {
  return apiFetch<Bootstrap>("/api/bootstrap?since=" + encodeURIComponent(cursor));
}

export { schedulePull as refreshWorkspace };
function schedulePull() {
  if (!lifetime || document.hidden || pullTimer !== undefined) return;
  if (pulling || pushing) {
    refreshAgain = true;
    return;
  }
  pullTimer = window.setTimeout(async () => {
    pullTimer = undefined;
    const session = lifetime;
    if (!session) return;
    if (pushing) {
      refreshAgain = true;
      return;
    }
    pulling = true;
    try {
      const from = cursor;
      const data = await apiFetch<Changes>("/api/data?since=" + encodeURIComponent(from));
      if (!session.signal.aborted && cursor === from) merge(data);
    } catch {
      // The next focus, event or fallback check will retry.
    } finally {
      pulling = false;
      if (refreshAgain) {
        refreshAgain = false;
        schedulePull();
      }
    }
  }, 100);
}

export function stopSync() {
  lifetime?.abort();
  lifetime = undefined;
  channel?.close();
  channel = undefined;
  window.clearTimeout(pushTimer);
  window.clearTimeout(pullTimer);
  pushTimer = pullTimer = undefined;
}

const pluginEndpoint = "/api/github/plugins";
let privateJob: Promise<PluginDiscovery> | undefined;

export function syncPrivatePlugins(force = false) {
  return privateJob ??= scanPrivate(force).finally(() => { privateJob = undefined; });
}

async function scanPrivate(force: boolean) {
  const session = lifetime;
  const status = await apiFetch<PluginDiscovery>(pluginEndpoint);
  if (!force && (!status.privateDue || status.privateSource === "server")) return status;
  const desktop = window.wizardApp?.privatePlugins;
  const send = (body: unknown) => apiFetch<PluginDiscovery>(pluginEndpoint + "/private", { method: "POST", body });
  if (!desktop || status.privateSource === "server" || getApiBase() !== DEFAULT_REMOTE_BASE) {
    return force ? send({ request: true }) : status;
  }
  if (!session || status.owner.toLowerCase() !== "amabdomo") return status;
  await syncProductChanges();
  if (session.signal.aborted) return status;
  const report = await desktop().catch(() => ({ unavailable: true }));
  await syncProductChanges();
  if (session.signal.aborted || getApiBase() !== DEFAULT_REMOTE_BASE) return status;
  const result = await send(report);
  window.dispatchEvent(new CustomEvent("wizard-private-result", { detail: result }));
  schedulePull();
  return result;
}

export function initSync(data: Changes) {
  stopSync();
  trackLocalEdits();
  merge(data);
  lifetime = new AbortController();
  const { signal } = lifetime;
  schedulePush();
  if (window.wizardApp?.privatePlugins && getApiBase() === DEFAULT_REMOTE_BASE) {
    const scan = () => void syncPrivatePlugins().catch(() => {});
    const startup = window.setTimeout(scan, 1500);
    const retry = window.setInterval(scan, 5 * 60_000);
    window.addEventListener("online", scan, { signal });
    window.addEventListener("wizard-private-scan", scan, { signal });
    signal.addEventListener("abort", () => {
      window.clearTimeout(startup);
      window.clearInterval(retry);
    }, { once: true });
  }
  document.addEventListener("visibilitychange", schedulePull, { signal });
  window.addEventListener("focus", schedulePull, { signal });
  window.addEventListener("online", schedulePull, { signal });
  window.addEventListener("pagehide", () => void push(), { signal });
  window.addEventListener("storage", event => {
    if (event.key && SYNCED_KEYS.includes(event.key)) notify();
    if (event.key?.startsWith("wizard-pending:") && event.newValue) schedulePush(3000);
  }, { signal });

  let lastCheck = Date.now();
  const timer = window.setInterval(() => {
    if (document.hidden) return;
    if (!channel || channel.readyState !== EventSource.OPEN || Date.now() - lastCheck >= 300000) {
      lastCheck = Date.now();
      schedulePull();
    }
  }, 30000);
  signal.addEventListener("abort", () => window.clearInterval(timer));
  if (typeof EventSource === "undefined") return;
  channel = new EventSource(getApiBase() + "/api/events" + getAuthQuery());
  channel.addEventListener("revision", event => {
    if (JSON.parse(event.data).cursor !== cursor) schedulePull();
  });
  channel.addEventListener("data-changed", event => {
    if (JSON.parse(event.data).clientId !== clientId) schedulePull();
  });
  channel.addEventListener("notification", event => {
    window.dispatchEvent(new CustomEvent("wizard-notification", { detail: JSON.parse(event.data) }));
  });
  channel.addEventListener("scan-private", () => window.dispatchEvent(new Event("wizard-private-scan")));
}
