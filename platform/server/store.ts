import type { SQLOutputValue } from "node:sqlite";
interface Entry { value: unknown; updatedAt: number; clientUpdatedAt?: number }
type Row = Record<string, SQLOutputValue>;
type Receipt = Entry & { accepted: boolean };
import fs = require("node:fs");
import path = require("node:path");
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { DatabaseSync } from "node:sqlite";
import { DATA_DIR } from "./data-dir";
import { prepareLicenses } from "./installations";
import { snapshotLegacyStore } from "./workspace-backup";

fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(path.join(DATA_DIR, "workspace.sqlite"));
db.exec("PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;");

function transaction<T>(work: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

// One row per existing sync key keeps older clients and backups compatible.
// The revision is independent of device clocks and survives a server restart.
transaction(() => {
  prepareLicenses(db);
  db.exec(`
    CREATE TABLE IF NOT EXISTS workspace (
      key TEXT PRIMARY KEY, payload TEXT NOT NULL, revision INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sync_state (
      id INTEGER PRIMARY KEY CHECK (id = 1), epoch TEXT NOT NULL, revision INTEGER NOT NULL
    ) STRICT;
  `);
  if (db.prepare("SELECT id FROM sync_state").get()) return;
  const legacy = snapshotLegacyStore(DATA_DIR)?.entries ?? {};
  const insert = db.prepare("INSERT INTO workspace VALUES (?, ?, 1)");
  for (const [key, entry] of Object.entries(legacy)) {
    if (!entry || typeof entry !== "object" || !("value" in entry)) {
      throw new Error("Unexpected legacy entry. Migration stopped.");
    }
    insert.run(key, JSON.stringify(entry));
  }
  if (!isDeepStrictEqual(getAll(), legacy)) throw new Error("Workspace migration verification failed");
  db.prepare("INSERT INTO sync_state VALUES (1, ?, 1)").run(randomUUID());
});

const readState = db.prepare("SELECT epoch, revision FROM sync_state WHERE id=1");
const selectEntry = db.prepare("SELECT payload FROM workspace WHERE key=?");
const changed = db.prepare("SELECT key, payload FROM workspace WHERE revision > ?");
const advance = db.prepare("UPDATE sync_state SET revision=revision+1 WHERE id=1 RETURNING revision");
const put = db.prepare(`
  INSERT INTO workspace VALUES (?, ?, ?)
  ON CONFLICT(key) DO UPDATE SET payload=excluded.payload, revision=excluded.revision
`);

function get(key: string): Entry | undefined {
  const row = selectEntry.get(key);
  return row && JSON.parse(String(row.payload));
}

function decode(rows: Row[]): Record<string, Entry> {
  return Object.fromEntries(rows.map(({ key, payload }) => [String(key), JSON.parse(String(payload))]));
}

function getAll() {
  return decode(db.prepare("SELECT key, payload FROM workspace").all());
}

function cursor() {
  const { epoch, revision } = readState.get() as { epoch: string; revision: number };
  return epoch + ":" + revision;
}

function changesSince(since?: unknown) {
  const { epoch, revision } = readState.get() as { epoch: string; revision: number };
  const [base, id] = String(since || "").split(":");
  const from = Number(id);
  const full = base !== epoch || !Number.isSafeInteger(from) || from < 1 || from > revision;
  const entries = full ? getAll() : decode(changed.all(from));
  return { cursor: epoch + ":" + revision, full, entries };
}

function mergeEntries(entries: (Entry & { key: string })[]) {
  return transaction(() => {
    const results: Record<string, Receipt> = Object.create(null);
    let revision;
    for (const entry of entries) {
      const key = String(entry?.key || "");
      if (!key) continue;
      const incoming = Number(entry.updatedAt) || 0;
      if (!Number.isFinite(incoming)) throw new Error("Invalid timestamp");
      const existing = get(key);
      const previous = Number(existing?.updatedAt) || 0;
      if (existing && incoming < previous) {
        results[key] = { accepted: false, ...existing };
        continue;
      }
      const value = entry.value ?? null;
      if (existing && isDeepStrictEqual(value, existing.value)) {
        results[key] = { accepted: true, ...existing };
        continue;
      }
      const next = { value, updatedAt: Math.max(incoming, Date.now(), previous + 1), clientUpdatedAt: incoming };
      revision ??= advance.get()!.revision;
      put.run(key, JSON.stringify(next), revision);
      results[key] = { accepted: true, ...next };
    }
    return results;
  });
}

function importStore(payload: unknown, mode: string) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Import payload must be an object keyed by storage key.");
  }
  return transaction(() => {
    if (mode === "replace") {
      db.exec("DELETE FROM workspace");
      db.prepare("UPDATE sync_state SET epoch=? WHERE id=1").run(randomUUID());
    }
    const { revision } = advance.get()!;
    for (const [key, raw] of Object.entries(payload)) {
      if (!key) continue;
      const wrapped = raw && typeof raw === "object" && "value" in raw;
      const value = wrapped ? raw.value : raw;
      const updatedAt = (wrapped && "updatedAt" in raw && Number(raw.updatedAt)) || Date.now();
      if (updatedAt >= (get(key)?.updatedAt ?? 0)) {
        put.run(key, JSON.stringify({ value: value ?? null, updatedAt }), revision);
      }
    }
    return getAll();
  });
}

const close = () => db.close();
export { db, close, DATA_DIR, get, getAll, changesSince, cursor, mergeEntries, importStore };
