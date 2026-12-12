import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export const digest = (key: string) => createHash("sha256").update(key).digest("hex");
export const dateUTC = (days = 0) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

export function prepareLicenses(db: DatabaseSync) {
  db.exec("CREATE TABLE IF NOT EXISTS product_licenses (" +
    "id TEXT PRIMARY KEY, product TEXT NOT NULL, digest TEXT UNIQUE NOT NULL, suffix TEXT NOT NULL, " +
    "customer TEXT NOT NULL, issued TEXT NOT NULL, expires TEXT NOT NULL, revoked INTEGER NOT NULL DEFAULT 0) STRICT;" +
    "CREATE INDEX IF NOT EXISTS product_license_list ON product_licenses(product, issued DESC)");
  if (!db.prepare("PRAGMA table_info(product_licenses)").all().some(c => c.name === "seats")) {
    // Existing clients used key-only verification. Keep it until their owner opts into limits.
    db.exec("ALTER TABLE product_licenses ADD COLUMN seats INTEGER NOT NULL DEFAULT 0");
  }
  db.exec("CREATE TABLE IF NOT EXISTS installations (" +
    "product TEXT NOT NULL, license TEXT NOT NULL, site TEXT NOT NULL, last_seen INTEGER NOT NULL," +
    "PRIMARY KEY(product,license,site)) STRICT");
}

function siteId(input: unknown) {
  if (typeof input !== "string") return "";
  const name = input.toLowerCase().trim().replace(/^https?:\/\//, "").replace(/\/$/, "").replace(/\.$/, "");
  return /^[a-z0-9][a-z0-9._-]{0,199}$/.test(name) ? name : "";
}

export function checkLicense(db: DatabaseSync, product: string, key: unknown, installation: unknown) {
  if (typeof key !== "string" || !/^wy_[a-f0-9]{48}$/.test(key)) return;
  const row = db.prepare("SELECT id,expires,seats FROM product_licenses WHERE digest=? AND product=? AND revoked=0")
    .get(digest(key), product);
  if (!row || (row.expires && String(row.expires) < dateUTC())) return;
  const site = siteId(installation);
  if (!site && (row.seats || installation)) return;
  if (site) {
    // Check and claim a slot in the same SQLite statement, even on simultaneous requests.
    const result = db.prepare(
      "INSERT INTO installations(product,license,site,last_seen) " +
      "SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM installations WHERE product=? AND license=? AND site=?) " +
      "OR ?=0 OR (SELECT count(*) FROM installations WHERE product=? AND license=?) < ? " +
      "ON CONFLICT(product,license,site) DO UPDATE SET last_seen=excluded.last_seen"
    ).run(product, row.id, site, Date.now(), product, row.id, site, row.seats, product, row.id, row.seats);
    if (!result.changes) return;
  }
  return { valid: true, expires: row.expires || null };
}

export function noteFreeInstall(db: DatabaseSync, product: string, installation: unknown) {
  const site = siteId(installation);
  if (!site) return;
  db.prepare("INSERT INTO installations VALUES (?,'',?,?) ON CONFLICT(product,license,site) DO UPDATE SET last_seen=excluded.last_seen")
    .run(product, digest(product + "/" + site), Date.now());
}
