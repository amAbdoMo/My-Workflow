"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getReminderCronToken = getReminderCronToken;
exports.provisionReminderCronToken = provisionReminderCronToken;
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
// A host's cron runner and web worker can have different home directories.
const TOKEN_FILE = path.join(__dirname, "data", "reminder-cron.key");
function getReminderCronToken() {
    if (process.env.WIZARD_CRON_SECRET)
        return process.env.WIZARD_CRON_SECRET;
    try {
        return fs.readFileSync(TOKEN_FILE, "utf8");
    }
    catch (error) {
        if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT")
            throw error;
        return "";
    }
}
function provisionReminderCronToken() {
    const token = getReminderCronToken();
    if (token)
        return token;
    const generated = crypto.randomBytes(32).toString("hex");
    fs.mkdirSync(path.dirname(TOKEN_FILE), { recursive: true, mode: 0o700 });
    try {
        fs.writeFileSync(TOKEN_FILE, generated, { encoding: "utf8", flag: "wx", mode: 0o600 });
        return generated;
    }
    catch (error) {
        if (!(error instanceof Error) || !("code" in error) || error.code !== "EEXIST")
            throw error;
        const existing = getReminderCronToken();
        if (!existing)
            throw error;
        return existing;
    }
}
