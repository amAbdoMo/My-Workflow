"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.licenseRegistry = licenseRegistry;
const node_crypto_1 = require("node:crypto");
const express_1 = require("express");
const auth_1 = require("./auth");
const catalog_1 = require("./catalog");
const products_1 = require("../shared/products");
const installations_1 = require("./installations");
const validSeats = (n) => Number.isInteger(n) && n >= 0 && n <= 10000;
const identifier = (id) => typeof id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(id);
const today = () => new Date().toISOString().slice(0, 10);
const proProduct = (id) => (0, catalog_1.products)().find(p => p.id === id && (0, products_1.hasPro)(p));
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
    const list = db.prepare("SELECT id, customer, issued, expires, suffix, revoked, seats FROM product_licenses WHERE product=? ORDER BY issued DESC");
    const sites = db.prepare("SELECT site FROM installations WHERE product=? AND license=? ORDER BY last_seen DESC");
    const issue = db.prepare("INSERT INTO product_licenses(id, product, digest, suffix, customer, issued, expires, seats) VALUES (?,?,?,?,?,?,?,?)");
    const revoke = db.prepare("UPDATE product_licenses SET revoked=? WHERE product=? AND id=?");
    const renew = db.prepare("UPDATE product_licenses SET expires=? WHERE product=? AND id=?");
    const routes = (0, express_1.Router)();
    routes.use((_req, res, next) => {
        res.setHeader("Cache-Control", "no-store");
        next();
    });
    routes.post("/verify", (req, res) => {
        const { key, productId, installation } = req.body ?? {};
        const match = identifier(productId) && proProduct(productId) && (0, installations_1.checkLicense)(db, productId, key, installation);
        res.json(match || { valid: false });
    });
    routes.use((req, res, next) => { if ((0, auth_1.requireAuth)(req, res))
        next(); });
    routes.get("/:product", (req, res) => {
        if (!proProduct(req.params.product))
            return res.json([]);
        res.json(list.all(req.params.product).map(row => ({ ...row, revoked: !!row.revoked,
            installations: sites.all(req.params.product, row.id).map(item => item.site) })));
    });
    routes.post("/:product", (req, res) => {
        const { customer, expires, seats = 0 } = req.body ?? {};
        if (!validSeats(seats))
            return res.status(400).json({ error: "Invalid installation limit." });
        if (!identifier(req.params.product) || typeof customer !== "string" || !customer.trim() || customer.length > 160 ||
            !validExpiry(expires))
            return res.status(400).json({ error: "Enter a customer and a valid expiration date or leave the date blank." });
        const product = proProduct(req.params.product);
        if (!product || product.archived)
            return res.status(409).json({ error: "Only active Pro editions can issue keys." });
        const key = "wy_" + (0, node_crypto_1.randomBytes)(24).toString("hex");
        const license = { id: (0, node_crypto_1.randomUUID)(), customer: customer.trim(), suffix: key.slice(-6), issued: new Date().toISOString(), expires, revoked: false };
        issue.run(license.id, req.params.product, (0, installations_1.digest)(key), license.suffix, license.customer, license.issued, expires, seats);
        res.status(201).json({ key, license: { ...license, seats, installations: [] } });
    });
    routes.put("/:product/:id", (req, res) => {
        const { revoked, expires, seats, release } = req.body ?? {};
        const { product, id } = req.params;
        if (!proProduct(product))
            return res.status(404).json({ error: "No Pro edition for this product." });
        if (typeof release === "string") {
            db.prepare("DELETE FROM installations WHERE product=? AND license=? AND site=?").run(product, id, release);
            return res.json({ ok: true });
        }
        if (seats !== undefined) {
            if (!validSeats(seats) || (seats && sites.all(product, id).length > seats)) {
                return res.status(400).json({ error: "Release unused installations before lowering this limit." });
            }
            const changed = db.prepare("UPDATE product_licenses SET seats=? WHERE product=? AND id=?").run(seats, product, id);
            return res.status(changed.changes ? 200 : 404).json({ ok: !!changed.changes });
        }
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
