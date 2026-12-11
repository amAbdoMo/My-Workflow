const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

// Keep the original bytes outside the deployment. Never overwrite a prior snapshot.
function snapshotLegacyStore(directory) {
  const source = path.join(directory, "store.json");
  if (!fs.existsSync(source)) return null;
  const bytes = fs.readFileSync(source);
  const digest = createHash("sha256").update(bytes).digest("hex");
  const backups = path.join(directory, "backups");
  fs.mkdirSync(backups, { recursive: true, mode: 0o700 });
  const file = path.join(backups, `before-sqlite-${digest}.json`);
  if (!fs.existsSync(file)) {
    const tmp = file + "." + process.pid + ".tmp";
    fs.writeFileSync(tmp, bytes, { mode: 0o600, flush: true });
    fs.renameSync(tmp, file);
  }
  if (!fs.readFileSync(file).equals(bytes)) throw new Error("Workspace backup verification failed");
  const entries = JSON.parse(bytes.toString("utf8"));
  if (!entries || typeof entries !== "object" || Array.isArray(entries)) {
    throw new Error("Invalid legacy workspace");
  }
  return { entries, file };
}

module.exports = { snapshotLegacyStore };
