"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.tag = exports.hasPro = exports.PRODUCTS_KEY = void 0;
exports.githubRepo = githubRepo;
exports.releaseOrder = releaseOrder;
exports.PRODUCTS_KEY = "wizard-schedules-products";
const hasPro = (p) => p.plan === "Pro" || p.plan === "Free + Pro";
exports.hasPro = hasPro;
function githubRepo(url) {
    return /^https:\/\/github\.com\/([\w-]+\/[\w.-]+?)(?:\.git)?\/?$/i.exec(url)?.[1] ?? "";
}
const tag = (version) => /^v/i.test(version) ? version : "v" + version;
exports.tag = tag;
function releaseOrder(a, b) {
    return Number(b.draft) - Number(a.draft) || b.date.localeCompare(a.date) ||
        (0, exports.tag)(b.version).localeCompare((0, exports.tag)(a.version), "en", { numeric: true });
}
