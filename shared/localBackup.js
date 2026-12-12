"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.selectLocalBackup = selectLocalBackup;
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const mail_1 = require("./mail");
function directories(root) {
    return (0, node_fs_1.readdirSync)(root, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name);
}
function inspect(root) {
    const entries = (0, node_fs_1.readdirSync)(root, { withFileTypes: true });
    const dirs = entries.filter(entry => entry.isDirectory()).map(entry => entry.name);
    const invalid = new Error("Backup folders do not match the account list. Choose an intact backup folder.");
    if (!dirs.length || entries.some(entry => entry.isSymbolicLink() || /\.eml$/i.test(entry.name) && entry.isFile()))
        throw invalid;
    const manifest = entries.find(entry => entry.name === "manifest.json");
    let accounts;
    let flat = false;
    if (manifest) {
        if (!manifest.isFile())
            throw invalid;
        let names;
        try {
            names = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.join)(root, manifest.name), "utf8")).accounts;
        }
        catch {
            throw invalid;
        }
        if (!Array.isArray(names) || names.length !== dirs.length ||
            names.some(name => typeof name !== "string" || !name.trim()))
            throw invalid;
        accounts = names;
    }
    else {
        // Windows also exports directly into a selected folder named after the mailbox.
        const nested = dirs.filter(dir => directories((0, node_path_1.join)(root, dir)).length > 0);
        if (nested.length && nested.length !== dirs.length)
            throw invalid;
        flat = !nested.length;
        accounts = flat ? [(0, node_path_1.basename)(root)] : dirs.sort();
    }
    const folders = new Map();
    const used = new Set();
    for (const account of accounts) {
        const name = manifest ? (0, mail_1.sanitizeFolderName)(account) : account;
        if ((!flat && !dirs.includes(name)) || used.has(name.toLowerCase()))
            throw invalid;
        used.add(name.toLowerCase());
        const path = flat ? root : (0, node_path_1.join)(root, name);
        const stat = (0, node_fs_1.lstatSync)(path, { bigint: true });
        if (!stat.isDirectory())
            throw invalid;
        const mailboxes = flat ? dirs : directories(path);
        if (!mailboxes.some(dir => dir.toUpperCase() === "INBOX") &&
            !mailboxes.some(dir => (0, node_fs_1.readdirSync)((0, node_path_1.join)(path, dir)).some(name => /\.eml$/i.test(name)))) {
            throw new Error("Choose a backup containing mailbox folders such as INBOX or Sent with .eml files.");
        }
        folders.set(account, { path, inode: stat.ino });
    }
    return folders;
}
function selectLocalBackup(root) {
    const folders = inspect(root);
    const info = { id: (0, node_crypto_1.randomUUID)(), name: (0, node_path_1.basename)(root), accounts: [...folders.keys()] };
    // Only an opaque selection ID and account labels cross the preload bridge.
    function resolve({ backupId, pairs }) {
        const mismatch = new Error("Backup accounts have changed or do not match. Choose the folder again and review each destination.");
        if (backupId !== info.id || !Array.isArray(pairs) || pairs.length !== folders.size)
            throw mismatch;
        const current = inspect(root);
        if (current.size !== folders.size)
            throw mismatch;
        const seen = new Set();
        const destinations = new Set();
        return pairs.map(({ backupAccount, target }) => {
            if (!backupAccount || seen.has(backupAccount) || !target?.user.trim() || !target.host.trim() || !target.pass)
                throw mismatch;
            seen.add(backupAccount);
            const destination = target.user.trim().toLowerCase();
            if (destinations.has(destination))
                throw mismatch;
            destinations.add(destination);
            const folder = current.get(backupAccount);
            const original = folders.get(backupAccount);
            if (!folder || original?.path !== folder.path || original.inode !== folder.inode)
                throw mismatch;
            return { accountName: backupAccount, accountDir: folder.path, target };
        });
    }
    return { info, resolve };
}
