import { ImapFlow } from "imapflow";
import type { TransferAccount } from "./contracts";

const naturalOrder = new Intl.Collator("en", { numeric: true });
const compareMessageFiles = naturalOrder.compare;

function normalizeImapAccount(account: TransferAccount | undefined) {
  const port = Number(account?.port || 993);

  return {
    host: String(account?.host || "").trim(),
    port: Number.isFinite(port) && port > 0 ? port : 993,
    secure: account?.secure !== false,
    user: String(account?.user || "").trim(),
    pass: String(account?.pass || ""),
    rejectUnauthorized: account?.rejectUnauthorized !== false,
  };
}

async function ensureConnected(client: ImapFlow & { socket?: { destroyed: boolean } }) {
  if (!client.usable || !client.socket || client.socket.destroyed) {
    await client.logout().catch(() => {});
    await client.connect();
  }
}

function createImapClient(account: TransferAccount | undefined) {
  const normalized = normalizeImapAccount(account);
  if (!normalized.host || !normalized.user || !normalized.pass) {
    throw new Error("Missing IMAP host, email, or password.");
  }

  const client = new ImapFlow({
    host: normalized.host,
    port: normalized.port,
    secure: normalized.secure,
    auth: { user: normalized.user, pass: normalized.pass },
    tls: { rejectUnauthorized: normalized.rejectUnauthorized !== false },
    logger: false,
  });

  client.on("error", () => {});
  return client;
}

function sanitizeImapError(cause: unknown): string {
  const error = cause as { name?: string; message?: string; errors?: unknown[]; response?: string; responseCode?: string } | null;
  if (error?.name === "AggregateError" && Array.isArray(error.errors)) {
    return error.errors.map((e) => sanitizeImapError(e)).join("; ");
  }
  const parts = [];
  if (error?.message) parts.push(error.message);
  if (error?.response) parts.push(`server: ${error.response}`);
  if (error?.responseCode) parts.push(`code: ${error.responseCode}`);
  if (!parts.length) parts.push(String(error || "Unknown IMAP error"));
  return parts.join(" | ")
    .replace(/password=[^\s,;]+/gi, "password=hidden")
    .replace(/pass=[^\s,;]+/gi, "pass=hidden");
}

function sanitizeFolderName(name: string) {
  return String(name).replace(/[<>:"/\\|?*]/g, "_").trim() || "unnamed";
}

async function listImapFolders(client: ImapFlow) {
  const folders = await client.list();
  const paths = new Set(["INBOX"]);
  folders.forEach((folder) => {
    if (folder?.path) paths.add(folder.path);
  });
  return [...paths];
}

async function ensureTargetFolder(client: ImapFlow, folder: string) {
  if (folder.toUpperCase() === "INBOX") return;
  try {
    await client.mailboxCreate(folder);
  } catch (error) {
    const message = String(error instanceof Error ? error.message : "").toLowerCase();
    if (!message.includes("exist")) throw error;
  }
}

async function getMessageIds(client: ImapFlow, folder: string) {
  const ids = new Set<string>();
  const lock = await client.getMailboxLock(folder);
  try {
    if (!client.mailbox || !client.mailbox.exists) return ids;
    for await (const message of client.fetch("1:*", { envelope: true })) {
      const messageId = String(message?.envelope?.messageId || "").trim().toLowerCase();
      if (messageId) ids.add(messageId);
    }
  } finally {
    lock.release();
  }
  return ids;
}

function buildDateQuery(dateFrom: string | undefined, dateTo: string | undefined) {
  if (!dateFrom && !dateTo) return "1:*";
  const parse = (str?: string) => {
    if (!str || !str.trim()) return null;
    const s = str.trim();
    const dm = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (dm) return new Date(parseInt(dm[3], 10), parseInt(dm[2], 10) - 1, parseInt(dm[1], 10));
    const ym = s.match(/^(\d{4})$/);
    if (ym) return new Date(parseInt(ym[1], 10), 0, 1);
    return null;
  };
  const from = parse(dateFrom);
  const to = parse(dateTo);
  const query: { since?: Date; before?: Date } = {};
  if (from) query.since = from;
  if (to) {
    if (/^\d{4}$/.test(String(dateTo).trim())) {
      query.before = new Date(to.getFullYear() + 1, 0, 1);
    } else {
      const next = new Date(to);
      next.setDate(next.getDate() + 1);
      query.before = next;
    }
  }
  return query;
}

export { createImapClient, ensureConnected, listImapFolders, ensureTargetFolder, getMessageIds, sanitizeImapError, sanitizeFolderName, buildDateQuery, compareMessageFiles };
