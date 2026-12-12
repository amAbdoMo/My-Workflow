"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const localBackup_1 = require("./localBackup");
function fixture(t, accounts) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "workflowy-local-mail-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    for (const name of accounts) {
        fs.mkdirSync(path.join(root, name, "INBOX"), { recursive: true });
        fs.writeFileSync(path.join(root, name, "INBOX", "1.eml"), name);
    }
    return root;
}
const route = (backupAccount, user) => ({
    backupAccount,
    target: { user, host: "mail.example.com", port: "993", secure: true, rejectUnauthorized: true, pass: "sample" },
});
test("local restores use the reviewed account keys even when directory, manifest and destination order differ", t => {
    const root = fixture(t, ["a", "z_team", "m"]);
    fs.writeFileSync(path.join(root, "manifest.json"), JSON.stringify({ accounts: ["z/team", "a", "m"] }));
    const backup = (0, localBackup_1.selectLocalBackup)(root);
    assert.deepEqual(backup.info.accounts, ["z/team", "a", "m"]);
    const pairs = [route("m", "first"), route("z/team", "second"), route("a", "third")];
    const routes = backup.resolve({ backupId: backup.info.id, pairs });
    assert.deepEqual(routes.map(({ accountDir, target }) => [fs.readFileSync(path.join(accountDir, "INBOX", "1.eml"), "utf8"), target.user]), [["m", "first"], ["z_team", "second"], ["a", "third"]]);
});
test("older Windows backups work with a parent folder or an individual account folder", t => {
    const root = fixture(t, ["z", "a"]);
    const selection = (0, localBackup_1.selectLocalBackup)(root);
    const pairs = [route("z", "new-z"), route("a", "new-a")];
    const routes = selection.resolve({ backupId: selection.info.id, pairs });
    assert.equal(routes[0].accountDir, path.join(root, "z"));
    const single = (0, localBackup_1.selectLocalBackup)(path.join(root, "a"));
    assert.deepEqual(single.info.accounts, ["a"]);
    assert.equal(single.resolve({ backupId: single.info.id, pairs: [pairs[1]] })[0].accountDir, path.join(root, "a"));
});
test("invalid, incomplete, duplicate and changed mappings are rejected before transfer", t => {
    const root = fixture(t, ["a", "b"]);
    const backup = (0, localBackup_1.selectLocalBackup)(root);
    const backupId = backup.info.id;
    const pairs = [route("a", "one"), route("b", "two")];
    assert.throws(() => backup.resolve({ backupId: "stale", pairs }));
    assert.throws(() => backup.resolve({ backupId, pairs: pairs.slice(1) }));
    for (const last of [route("a", "two"), route("b", "ONE"), route("../b", "two"), route("b", "")]) {
        assert.throws(() => backup.resolve({ backupId, pairs: [pairs[0], last] }));
    }
    fs.renameSync(path.join(root, "b"), path.join(root, "c"));
    assert.throws(() => backup.resolve({ backupId, pairs }));
    fs.mkdirSync(path.join(root, "b", "INBOX"), { recursive: true });
    assert.throws(() => backup.resolve({ backupId, pairs }));
    fs.renameSync(path.join(root, "c"), path.join(root, "a", "original"));
    assert.throws(() => backup.resolve({ backupId, pairs }));
});
test("never guesses a mapping from incomplete or ambiguous backup metadata", t => {
    const root = fixture(t, ["a_b", "c"]);
    for (const manifest of ["{", "{}", '{"accounts":["a/b","a:b"]}', '{"accounts":["a_b","other"]}']) {
        fs.writeFileSync(path.join(root, "manifest.json"), manifest);
        assert.throws(() => (0, localBackup_1.selectLocalBackup)(root));
    }
    assert.throws(() => (0, localBackup_1.selectLocalBackup)(fixture(t, [])));
    assert.throws(() => (0, localBackup_1.selectLocalBackup)(fixture(t, ["", "b"])));
});
