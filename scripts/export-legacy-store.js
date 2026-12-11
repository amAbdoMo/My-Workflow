"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
// Run with the service stopped. Never replace the original migration input.
const fs = require("node:fs");
const path = require("node:path");
const node_sqlite_1 = require("node:sqlite");
const data_dir_1 = require("../server/data-dir");
const output = process.argv[2];
if (!output)
    throw new Error("Specify a new JSON output path outside the deployment.");
const db = new node_sqlite_1.DatabaseSync(path.join(data_dir_1.DATA_DIR, "workspace.sqlite"), { readOnly: true });
const rows = db.prepare("SELECT key, payload FROM workspace").all();
db.close();
const store = Object.fromEntries(rows.map(({ key, payload }) => [key, JSON.parse(String(payload))]));
fs.writeFileSync(output, JSON.stringify(store), { flag: "wx", mode: 0o600, flush: true });
require("node:assert/strict").deepEqual(JSON.parse(fs.readFileSync(output, "utf8")), store);
console.log("Verified", rows.length, "exported keys.");
