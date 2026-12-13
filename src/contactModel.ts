import type { Client, Id, LedgerEntry, ProjectSummary } from "../platform/shared/contracts";
import { balanceCents, convertMoney, isIncoming, PAYMENTS_KEY } from "../platform/shared/paymentModel";
import { readEntries } from "./paymentEntries";

export const CLIENTS_KEY = "wizard-schedules-clients";
export type ContactDraft = { original?: Client; value: Client };

export function contactKey(name: string) {
  return name.normalize().trim().replace(/\s+/g, " ").toLowerCase();
}

export function contactIndex(contacts: Client[]) {
  const byId = new Map(contacts.map(contact => [String(contact.id), contact]));
  const byName = new Map<string, Client | undefined>();
  for (const contact of contacts) {
    const key = contactKey(contact.name);
    // A legacy name shared by multiple contacts is not a safe match.
    byName.set(key, byName.has(key) ? undefined : contact);
  }
  const named = (name: string) => byName.get(contactKey(name));
  const forPayment = (entry: LedgerEntry) => entry.contactId == null
    ? named(entry.person) : byId.get(String(entry.contactId));
  return { named, forPayment };
}

export function directory(contacts: Client[], projects: ProjectSummary[], entries: LedgerEntry[], currency: string, rate: number) {
  const records = contacts.map(contact => ({
    contact, projects: [] as ProjectSummary[], entries: [] as LedgerEntry[], receive: 0, pay: 0,
  }));
  const byId = new Map(records.map(record => [String(record.contact.id), record]));
  const index = contactIndex(contacts);
  for (const project of projects) {
    const record = byId.get(String(project.clientId));
    if (!record) continue;
    record.projects.push(project);
    if (!project.removedFromPayments && !project.effectivePaid && project.priceValue > 0) {
      record.receive += convertMoney(project.remainingValue * 100, project.currency, currency, rate);
    }
  }
  for (const entry of entries) {
    const contact = index.forPayment(entry);
    const record = contact && byId.get(String(contact.id));
    if (!record) continue;
    record.entries.push(entry);
    record[isIncoming(entry) ? "receive" : "pay"] += convertMoney(balanceCents(entry), entry.currency, currency, rate);
  }
  return records;
}

export type ContactRecord = ReturnType<typeof directory>[number];

export function deletionBlock(contact: Client, projects: {clientId: Id}[], entries: LedgerEntry[] | null, draftId?: Id) {
  const matches = (id?: Id) => id != null && String(id) === String(contact.id);
  if (!entries) return "Payments couldn’t be checked. Reload before deleting this contact.";
  if (projects.some(project => matches(project.clientId)) ||
      entries.some(entry => entry.contactId == null ? contactKey(entry.person) === contactKey(contact.name) : matches(entry.contactId))) {
    return "To delete this contact, reassign their projects and payment entries first.";
  }
  if (matches(draftId)) return "This contact is used in a project draft. Change its client first.";
  return "";
}

export function draftChanged(draft: ContactDraft) {
  const { value, original } = draft;
  return (value.category ?? "Other") !== (original?.category ?? "Other") ||
    (["name", "phone", "email", "notes"] as const).some(field => (value[field] ?? "") !== (original?.[field] ?? ""));
}

export function saveContact(contacts: Client[], { original, value }: ContactDraft) {
  const name = value.name.trim();
  const email = value.email?.trim();
  if (!name) throw new Error("Enter a contact name.");
  if (email && !/^[^\s@]+@[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
  if (contacts.some(c => c.id !== original?.id && contactKey(c.name) === contactKey(name))) {
    throw new Error("This name is already in Contacts. Use a distinct name to keep payments separate.");
  }
  const saved = { ...value, name, email, phone: value.phone?.trim(), notes: value.notes?.trim() };
  const next = original ? contacts.map(c => c.id === original.id ? saved : c) : [...contacts, saved];
  // Older payment records only stored the name. Pin them before a rename, keeping reminders readable.
  if (original && original.name !== name) {
    const entries = readEntries();
    const index = contactIndex(contacts);
    const updated = entries.map(entry => index.forPayment(entry)?.id === original.id
      ? { ...entry, contactId: saved.id, person: name } : entry);
    if (updated.some((entry, i) => entry !== entries[i])) {
      localStorage.setItem(PAYMENTS_KEY, JSON.stringify(updated));
      try {
        localStorage.setItem(CLIENTS_KEY, JSON.stringify(next));
      } catch (error) {
        localStorage.setItem(PAYMENTS_KEY, JSON.stringify(entries));
        throw error;
      }
      return next;
    }
  }
  localStorage.setItem(CLIENTS_KEY, JSON.stringify(next));
  return next;
}
