import { randomUUID } from "node:crypto";
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { LocalBackup, Transfer } from "./contracts";
import { sanitizeFolderName } from "./mail";

function directories(root: string) {
  return readdirSync(root, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name);
}

function inspect(root: string) {
  const entries = readdirSync(root, { withFileTypes: true });
  const dirs = entries.filter(entry => entry.isDirectory()).map(entry => entry.name);
  const invalid = new Error("Backup folders do not match the account list. Choose an intact backup folder.");
  if (!dirs.length || entries.some(entry => entry.isSymbolicLink() || /\.eml$/i.test(entry.name) && entry.isFile())) throw invalid;
  const manifest = entries.find(entry => entry.name === "manifest.json");
  let accounts: string[];
  let flat = false;
  if (manifest) {
    if (!manifest.isFile()) throw invalid;
    let names: unknown;
    try {
      names = JSON.parse(readFileSync(join(root, manifest.name), "utf8")).accounts;
    } catch {
      throw invalid;
    }
    if (!Array.isArray(names) || names.length !== dirs.length ||
        names.some(name => typeof name !== "string" || !name.trim())) throw invalid;
    accounts = names;
  } else {
    // Windows also exports directly into a selected folder named after the mailbox.
    const nested = dirs.filter(dir => directories(join(root, dir)).length > 0);
    if (nested.length && nested.length !== dirs.length) throw invalid;
    flat = !nested.length;
    accounts = flat ? [basename(root)] : dirs.sort();
  }
  const folders = new Map<string, { path: string; inode: bigint }>();
  const used = new Set<string>();
  for (const account of accounts) {
    const name = manifest ? sanitizeFolderName(account) : account;
    if ((!flat && !dirs.includes(name)) || used.has(name.toLowerCase())) throw invalid;
    used.add(name.toLowerCase());
    const path = flat ? root : join(root, name);
    const stat = lstatSync(path, { bigint: true });
    if (!stat.isDirectory()) throw invalid;
    const mailboxes = flat ? dirs : directories(path);
    if (!mailboxes.some(dir => dir.toUpperCase() === "INBOX") &&
        !mailboxes.some(dir => readdirSync(join(path, dir)).some(name => /\.eml$/i.test(name)))) {
      throw new Error("Choose a backup containing mailbox folders such as INBOX or Sent with .eml files.");
    }
    folders.set(account, { path, inode: stat.ino });
  }
  return folders;
}

export function selectLocalBackup(root: string) {
  const folders = inspect(root);
  const info: LocalBackup = { id: randomUUID(), name: basename(root), accounts: [...folders.keys()] };
  // Only an opaque selection ID and account labels cross the preload bridge.
  function resolve({ backupId, pairs }: Transfer) {
    const mismatch = new Error("Backup accounts have changed or do not match. Choose the folder again and review each destination.");
    if (backupId !== info.id || !Array.isArray(pairs) || pairs.length !== folders.size) throw mismatch;
    const current = inspect(root);
    if (current.size !== folders.size) throw mismatch;
    const seen = new Set<string>();
    const destinations = new Set<string>();
    return pairs.map(({ backupAccount, target }) => {
      if (!backupAccount || seen.has(backupAccount) || !target?.user.trim() || !target.host.trim() || !target.pass) throw mismatch;
      seen.add(backupAccount);
      const destination = target.user.trim().toLowerCase();
      if (destinations.has(destination)) throw mismatch;
      destinations.add(destination);
      const folder = current.get(backupAccount);
      const original = folders.get(backupAccount);
      if (!folder || original?.path !== folder.path || original.inode !== folder.inode) throw mismatch;
      return { accountName: backupAccount, accountDir: folder.path, target };
    });
  }
  return { info, resolve };
}
