"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.licenseRegistry = licenseRegistry;
const node_crypto_1 = require("node:crypto");
const express_1 = require("express");
const auth_1 = require("./auth");
const digest = (key) => (0, node_crypto_1.createHash)("sha256").update(key).digest("hex");
const identifier = (id) => typeof id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(id);
const today = () => new Date().toISOString().slice(0, 10);
function validExpiry(value) {
    if (value === "")
        return true;
    if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d$/.test(value) || value < today())
        return false;
    const d = new Date(value);
    return Number.isFinite(d.getTime()) && d.toISOString().startsWith(value);
}
// Keep hashes and revocations outside the last-write-wins workspace and its client backups.
function licenseRegistry(db) {
    db.exec("CREATE TABLE IF NOT EXISTS product_licenses (" +
        "id TEXT PRIMARY KEY, product TEXT NOT NULL, digest TEXT UNIQUE NOT NULL, suffix TEXT NOT NULL, " +
        "customer TEXT NOT NULL, issued TEXT NOT NULL, expires TEXT NOT NULL, revoked INTEGER NOT NULL DEFAULT 0) STRICT;" +
        "CREATE INDEX IF NOT EXISTS product_license_list ON product_licenses(product, issued DESC)");
    const lookup = db.prepare("SELECT expires FROM product_licenses WHERE digest=? AND product=? AND revoked=0");
    const list = db.prepare("SELECT id, customer, issued, expires, suffix, revoked FROM product_licenses WHERE product=? ORDER BY issued DESC");
    const issue = db.prepare("INSERT INTO product_licenses(id, product, digest, suffix, customer, issued, expires) VALUES (?,?,?,?,?,?,?)");
    const revoke = db.prepare("UPDATE product_licenses SET revoked=? WHERE product=? AND id=?");
    const renew = db.prepare("UPDATE product_licenses SET expires=? WHERE product=? AND id=?");
    const routes = (0, express_1.Router)();
    routes.use((_req, res, next) => {
        res.setHeader("Cache-Control", "no-store");
        next();
    });
    routes.post("/verify", (req, res) => {
        const { key, productId } = req.body ?? {};
        const match = identifier(productId) && typeof key === "string" && /^wy_[a-f0-9]{48}$/.test(key)
            ? lookup.get(digest(key), productId) : undefined;
        if (!match || (match.expires && String(match.expires) < today()))
            return res.json({ valid: false });
        res.json({ valid: true, expires: match.expires || null });
    });
    routes.use((req, res, next) => { if ((0, auth_1.requireAuth)(req, res))
        next(); });
    routes.get("/:product", (req, res) => {
        res.json(list.all(req.params.product).map(row => ({ ...row, revoked: !!row.revoked })));
    });
    routes.post("/:product", (req, res) => {
        const { customer, expires } = req.body ?? {};
        if (!identifier(req.params.product) || typeof customer !== "string" || !customer.trim() || customer.length > 160 ||
            !validExpiry(expires))
            return res.status(400).json({ error: "Enter a customer and a valid expiration date or leave the date blank." });
        const key = "wy_" + (0, node_crypto_1.randomBytes)(24).toString("hex");
        const license = { id: (0, node_crypto_1.randomUUID)(), customer: customer.trim(), suffix: key.slice(-6), issued: new Date().toISOString(), expires, revoked: false };
        issue.run(license.id, req.params.product, digest(key), license.suffix, license.customer, license.issued, expires);
        res.status(201).json({ key, license });
    });
    routes.put("/:product/:id", (req, res) => {
        const { revoked, expires } = req.body ?? {};
        const result = typeof revoked === "boolean" ? revoke.run(Number(revoked), req.params.product, req.params.id)
            : validExpiry(expires) ? renew.run(expires, req.params.product, req.params.id) : undefined;
        if (!result)
            return res.status(400).json({ error: "Select a valid date or leave the date blank." });
        if (!result.changes)
            return res.status(404).json({ error: "License not found. Refresh the list." });
        res.json({ ok: true });
    });
    return routes;
}
