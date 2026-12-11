// Run with the service stopped. Never replace the original migration input.
import fs = require("node:fs");
import path = require("node:path");
import { DatabaseSync } from "node:sqlite";
import { DATA_DIR } from "../server/data-dir";
const output = process.argv[2];
if (!output) throw new Error("Specify a new JSON output path outside the deployment.");
const db = new DatabaseSync(path.join(DATA_DIR, "workspace.sqlite"), { readOnly: true });
const rows = db.prepare("SELECT key, payload FROM workspace").all();
db.close();
const store = Object.fromEntries(rows.map(({ key, payload }) => [key, JSON.parse(String(payload))]));
fs.writeFileSync(output, JSON.stringify(store), { flag: "wx", mode: 0o600, flush: true });
require("node:assert/strict").deepEqual(JSON.parse(fs.readFileSync(output, "utf8")), store);
console.log("Verified", rows.length, "exported keys.");
