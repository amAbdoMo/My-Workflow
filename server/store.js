"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DATA_DIR = exports.close = exports.db = void 0;
exports.get = get;
exports.getAll = getAll;
exports.changesSince = changesSince;
exports.cursor = cursor;
exports.mergeEntries = mergeEntries;
exports.importStore = importStore;
const fs = require("node:fs");
const path = require("node:path");
const node_crypto_1 = require("node:crypto");
const node_util_1 = require("node:util");
const node_sqlite_1 = require("node:sqlite");
const data_dir_1 = require("./data-dir");
Object.defineProperty(exports, "DATA_DIR", { enumerable: true, get: function () { return data_dir_1.DATA_DIR; } });
const installations_1 = require("./installations");
const workspace_backup_1 = require("./workspace-backup");
fs.mkdirSync(data_dir_1.DATA_DIR, { recursive: true, mode: 0o700 });
const db = new node_sqlite_1.DatabaseSync(path.join(data_dir_1.DATA_DIR, "workspace.sqlite"));
exports.db = db;
db.exec("PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;");
function transaction(work) {
    db.exec("BEGIN IMMEDIATE");
    try {
        const result = work();
        db.exec("COMMIT");
        return result;
    }
    catch (error) {
        db.exec("ROLLBACK");
        throw error;
    }
}
// One row per existing sync key keeps older clients and backups compatible.
// The revision is independent of device clocks and survives a server restart.
transaction(() => {
    (0, installations_1.prepareLicenses)(db);
    db.exec(`
    CREATE TABLE IF NOT EXISTS workspace (
      key TEXT PRIMARY KEY, payload TEXT NOT NULL, revision INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sync_state (
      id INTEGER PRIMARY KEY CHECK (id = 1), epoch TEXT NOT NULL, revision INTEGER NOT NULL
    ) STRICT;
  `);
    if (db.prepare("SELECT id FROM sync_state").get())
        return;
    const legacy = (0, workspace_backup_1.snapshotLegacyStore)(data_dir_1.DATA_DIR)?.entries ?? {};
    const insert = db.prepare("INSERT INTO workspace VALUES (?, ?, 1)");
    for (const [key, entry] of Object.entries(legacy)) {
        if (!entry || typeof entry !== "object" || !("value" in entry)) {
            throw new Error("Unexpected legacy entry. Migration stopped.");
        }
        insert.run(key, JSON.stringify(entry));
    }
    if (!(0, node_util_1.isDeepStrictEqual)(getAll(), legacy))
        throw new Error("Workspace migration verification failed");
    db.prepare("INSERT INTO sync_state VALUES (1, ?, 1)").run((0, node_crypto_1.randomUUID)());
});
const readState = db.prepare("SELECT epoch, revision FROM sync_state WHERE id=1");
const selectEntry = db.prepare("SELECT payload FROM workspace WHERE key=?");
const changed = db.prepare("SELECT key, payload FROM workspace WHERE revision > ?");
const advance = db.prepare("UPDATE sync_state SET revision=revision+1 WHERE id=1 RETURNING revision");
const put = db.prepare(`
  INSERT INTO workspace VALUES (?, ?, ?)
  ON CONFLICT(key) DO UPDATE SET payload=excluded.payload, revision=excluded.revision
`);
function get(key) {
    const row = selectEntry.get(key);
    return row && JSON.parse(String(row.payload));
}
function decode(rows) {
    return Object.fromEntries(rows.map(({ key, payload }) => [String(key), JSON.parse(String(payload))]));
}
function getAll() {
    return decode(db.prepare("SELECT key, payload FROM workspace").all());
}
function cursor() {
    const { epoch, revision } = readState.get();
    return epoch + ":" + revision;
}
function changesSince(since) {
    const { epoch, revision } = readState.get();
    const [base, id] = String(since || "").split(":");
    const from = Number(id);
    const full = base !== epoch || !Number.isSafeInteger(from) || from < 1 || from > revision;
    const entries = full ? getAll() : decode(changed.all(from));
    return { cursor: epoch + ":" + revision, full, entries };
}
function mergeEntries(entries) {
    return transaction(() => {
        const results = Object.create(null);
        let revision;
        for (const entry of entries) {
            const key = String(entry?.key || "");
            if (!key)
                continue;
            const incoming = Number(entry.updatedAt) || 0;
            if (!Number.isFinite(incoming))
                throw new Error("Invalid timestamp");
            const existing = get(key);
            const previous = Number(existing?.updatedAt) || 0;
            if (existing && incoming < previous) {
                results[key] = { accepted: false, ...existing };
                continue;
            }
            const value = entry.value ?? null;
            if (existing && (0, node_util_1.isDeepStrictEqual)(value, existing.value)) {
                results[key] = { accepted: true, ...existing };
                continue;
            }
            const next = { value, updatedAt: Math.max(incoming, Date.now(), previous + 1), clientUpdatedAt: incoming };
            revision ??= advance.get().revision;
            put.run(key, JSON.stringify(next), revision);
            results[key] = { accepted: true, ...next };
        }
        return results;
    });
}
function importStore(payload, mode) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw new Error("Import payload must be an object keyed by storage key.");
    }
    return transaction(() => {
        if (mode === "replace") {
            db.exec("DELETE FROM workspace");
            db.prepare("UPDATE sync_state SET epoch=? WHERE id=1").run((0, node_crypto_1.randomUUID)());
        }
        const { revision } = advance.get();
        for (const [key, raw] of Object.entries(payload)) {
            if (!key)
                continue;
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
exports.close = close;
