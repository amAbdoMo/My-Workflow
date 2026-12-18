import type { Client, LedgerEntry, Note, ProjectSummary } from "../platform/shared/contracts";
import {
  balanceCents,
  convertMoney,
  formatMoney,
  isIncoming,
  normalizeCurrency,
  normalizePayments,
  PAYMENT_TYPES,
  type Installment,
} from "../platform/shared/paymentModel";
import { contactIndex } from "./contactModel";

export const INVOICE_PROFILE_KEY = "wizard-schedules-invoice-profile";

export type InvoiceTemplate = "modern" | "minimal" | "bold";
export type InvoiceAccent = "mint" | "slate" | "ocean" | "violet" | "amber";
export type InvoiceStatusFilter = "all" | "unpaid" | "paid";
export type InvoiceDirectionFilter = "all" | "receive" | "pay";
export type InvoiceItemStatus = "paid" | "partial" | "unpaid";

export interface InvoiceProfile {
  senderName: string;
  senderDetails: string;
  footerNote: string;
  accent: InvoiceAccent;
  template: InvoiceTemplate;
  prefix: string;
  nextSequence: number;
  lastYear: number;
}

export interface InvoiceSourceRow {
  id: string;
  kind: keyof typeof PAYMENT_TYPES;
  person: string;
  contactId?: string | number;
  text: string;
  currency: string;
  cents: number;
  remaining: number;
  incoming: boolean;
  removed?: boolean;
  dueAt?: string;
  notes?: string;
  projectNotes?: Note[];
  history?: LedgerEntry["history"];
  installments?: Installment[];
  projectPaid?: boolean;
  projectDeadline?: string;
}

export interface InvoicePaymentRecord {
  id: string;
  itemId: string;
  itemTitle: string;
  date: string;
  kind: "payment" | "discount" | "marked-paid";
  incoming: boolean;
  note: string;
  amountCents: number;
  originalAmountCents: number;
  originalCurrency: string;
  converted: boolean;
}

export interface InvoiceLineItem {
  id: string;
  title: string;
  person: string;
  kindLabel: string;
  incoming: boolean;
  status: InvoiceItemStatus;
  dueDate: string;
  notes?: string;
  projectNotes?: Note[];
  totalCents: number;
  paidCents: number;
  discountCents: number;
  remainingCents: number;
  originalCurrency: string;
  originalTotalCents: number;
  originalRemainingCents: number;
  converted: boolean;
}

export interface InvoiceTotals {
  totalCents: number;
  paidCents: number;
  discountCents: number;
  remainingCents: number;
  itemCount: number;
  paidCount: number;
  partialCount: number;
  unpaidCount: number;
  overallStatus: InvoiceItemStatus;
}

export interface InvoiceComputed {
  items: InvoiceLineItem[];
  payments: InvoicePaymentRecord[];
  totals: InvoiceTotals;
  currency: string;
  hasConversion: boolean;
  hasIncoming: boolean;
  hasOutgoing: boolean;
  suggestedTitle: string;
  suggestedDueDate: string;
}

export const INVOICE_ACCENTS: { value: InvoiceAccent; label: string; color: string }[] = [
  { value: "mint", label: "Mint", color: "#0f9f78" },
  { value: "slate", label: "Slate", color: "#1e293b" },
  { value: "ocean", label: "Ocean", color: "#2563eb" },
  { value: "violet", label: "Violet", color: "#6d28d9" },
  { value: "amber", label: "Amber", color: "#b45309" },
];

export const INVOICE_TEMPLATES: { value: InvoiceTemplate; label: string; hint: string }[] = [
  { value: "modern", label: "Modern", hint: "Accent bar & KPI cards" },
  { value: "minimal", label: "Minimal", hint: "Clean classic ledger" },
  { value: "bold", label: "Bold", hint: "Full header banner" },
];

export function defaultInvoiceProfile(year = new Date().getFullYear()): InvoiceProfile {
  return {
    senderName: "",
    senderDetails: "",
    footerNote: "Thank you for your business.",
    accent: "mint",
    template: "modern",
    prefix: "INV",
    nextSequence: 1,
    lastYear: year,
  };
}

export function readInvoiceProfile(year = new Date().getFullYear()): InvoiceProfile {
  const fallback = defaultInvoiceProfile(year);
  try {
    const raw = JSON.parse(localStorage.getItem(INVOICE_PROFILE_KEY) || "null");
    if (!raw || typeof raw !== "object") return fallback;
    const accent = INVOICE_ACCENTS.some(item => item.value === raw.accent) ? raw.accent : fallback.accent;
    const template = INVOICE_TEMPLATES.some(item => item.value === raw.template) ? raw.template : fallback.template;
    const savedYear = Number.isInteger(raw.lastYear) && raw.lastYear >= 2000 ? raw.lastYear : year;
    const savedSeq = Number.isInteger(raw.nextSequence) && raw.nextSequence >= 1 ? raw.nextSequence : 1;
    const nextSequence = savedYear === year ? savedSeq : 1;
    return {
      senderName: typeof raw.senderName === "string" ? raw.senderName : fallback.senderName,
      senderDetails: typeof raw.senderDetails === "string" ? raw.senderDetails : fallback.senderDetails,
      footerNote: typeof raw.footerNote === "string" ? raw.footerNote : fallback.footerNote,
      accent,
      template,
      prefix: typeof raw.prefix === "string" && raw.prefix.trim() ? raw.prefix.trim().slice(0, 12) : fallback.prefix,
      nextSequence,
      lastYear: year,
    };
  } catch {
    return fallback;
  }
}

export function saveInvoiceProfile(profile: InvoiceProfile) {
  try {
    localStorage.setItem(INVOICE_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors so invoice export still works.
  }
}

export function formatInvoiceNumber(profile: Pick<InvoiceProfile, "prefix" | "nextSequence" | "lastYear">) {
  const prefix = profile.prefix.trim() || "INV";
  return `${prefix}-${profile.lastYear}-${String(Math.max(1, profile.nextSequence)).padStart(3, "0")}`;
}

export function bumpInvoiceSequence(profile: InvoiceProfile, usedNumber: string): InvoiceProfile {
  const year = new Date().getFullYear();
  const expected = formatInvoiceNumber({ ...profile, lastYear: year, nextSequence: profile.lastYear === year ? profile.nextSequence : 1 });
  if (usedNumber.trim() !== expected) return profile;
  const next: InvoiceProfile = {
    ...profile,
    lastYear: year,
    nextSequence: (profile.lastYear === year ? profile.nextSequence : 1) + 1,
  };
  saveInvoiceProfile(next);
  return next;
}

export function localIsoDate(now = new Date()) {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function formatDisplayDate(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const [year, month, day] = trimmed.slice(0, 10).split("-");
    return `${day}/${month}/${year}`;
  }
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) return trimmed;
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return trimmed;
  return formatDisplayDate(localIsoDate(new Date(parsed)));
}

function toIsoDate(value?: string) {
  const trimmed = (value || "").trim();
  if (!trimmed) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  const slash = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (slash) return `${slash[3]}-${slash[2]}-${slash[1]}`;
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return "";
  return localIsoDate(new Date(parsed));
}

export function buildSourceRows(entries: LedgerEntry[], projects: ProjectSummary[], clients: Client[]): InvoiceSourceRow[] {
  const directory = contactIndex(clients);
  const entryRows: InvoiceSourceRow[] = entries.map(entry => ({
    id: entry.id || `entry-${entry.person}-${entry.text}`,
    kind: entry.kind,
    person: directory.forPayment(entry)?.name ?? entry.person,
    contactId: entry.contactId,
    text: entry.text,
    currency: normalizeCurrency(entry.currency),
    cents: Math.max(0, entry.cents),
    remaining: Math.max(0, balanceCents(entry)),
    incoming: isIncoming(entry),
    dueAt: entry.dueAt,
    notes: entry.notes,
    history: entry.history || [],
  }));
  const projectRows: InvoiceSourceRow[] = projects
    .filter(site => site.priceValue > 0 && !site.removedFromPayments)
    .map(site => ({
      id: `project-payment-${site.id}`,
      kind: "project",
      person: site.clientName,
      contactId: site.clientId,
      text: site.name,
      currency: normalizeCurrency(site.currency, site.price),
      cents: Math.round(site.priceValue * 100),
      remaining: site.effectivePaid ? 0 : Math.max(0, Math.round(site.remainingValue * 100)),
      incoming: true,
      dueAt: site.paymentReminder?.dueAt || "",
      projectNotes: site.notesList,
      installments: normalizePayments(site.payments),
      projectPaid: Boolean(site.paid),
      projectDeadline: site.deadline,
    }));
  return [...entryRows, ...projectRows];
}

export function rowStatus(row: Pick<InvoiceSourceRow, "cents" | "remaining">): InvoiceItemStatus {
  if (row.remaining <= 0) return "paid";
  if (row.remaining < row.cents) return "partial";
  return "unpaid";
}

export function filterInvoiceRows(
  rows: InvoiceSourceRow[],
  options: { contact: string; status: InvoiceStatusFilter; direction: InvoiceDirectionFilter }
) {
  return rows.filter(row => {
    if (options.contact && row.person !== options.contact) return false;
    if (options.direction === "receive" && !row.incoming) return false;
    if (options.direction === "pay" && row.incoming) return false;
    const status = rowStatus(row);
    if (options.status === "unpaid" && status === "paid") return false;
    if (options.status === "paid" && status !== "paid") return false;
    return true;
  });
}

export function inferDefaultCurrency(rows: InvoiceSourceRow[], fallbackCurrency: string) {
  const currencies = Array.from(new Set(rows.map(row => normalizeCurrency(row.currency))));
  if (currencies.length === 1) return currencies[0];
  return normalizeCurrency(fallbackCurrency);
}

export function buildInvoiceData(
  rows: InvoiceSourceRow[],
  targetCurrency: string,
  usdEgpRate: number
): InvoiceComputed {
  const currency = normalizeCurrency(targetCurrency);
  const convertCents = (cents: number, from: string) =>
    Math.round(convertMoney(cents, from, currency, usdEgpRate));

  let totalCents = 0;
  let paidCents = 0;
  let discountCents = 0;
  let remainingCents = 0;
  let paidCount = 0;
  let partialCount = 0;
  let unpaidCount = 0;
  let hasConversion = false;
  let hasIncoming = false;
  let hasOutgoing = false;

  const payments: InvoicePaymentRecord[] = [];
  const openDueDates: string[] = [];

  const items: InvoiceLineItem[] = rows.map(row => {
    const sourceCurrency = normalizeCurrency(row.currency);
    const converted = sourceCurrency !== currency;
    if (converted) hasConversion = true;
    if (row.incoming) hasIncoming = true;
    else hasOutgoing = true;

    const itemTotal = convertCents(row.cents, sourceCurrency);
    let itemDiscount = 0;
    let itemPaid = 0;
    let itemRemaining = 0;

    if (row.kind === "project") {
      const installments = row.installments || [];
      let loggedConverted = 0;
      for (const inst of installments) {
        const instCurrency = normalizeCurrency(inst.currency);
        const origCents = Math.round(inst.amount * 100);
        const instConverted = convertCents(origCents, instCurrency);
        if (instCurrency !== currency) hasConversion = true;
        loggedConverted += instConverted;
        payments.push({
          id: `${row.id}-${inst.id}`,
          itemId: row.id,
          itemTitle: row.text,
          date: toIsoDate(inst.date),
          kind: "payment",
          incoming: true,
          note: inst.label || "",
          amountCents: instConverted,
          originalAmountCents: origCents,
          originalCurrency: instCurrency,
          converted: instCurrency !== currency,
        });
      }
      if (row.remaining <= 0) {
        itemPaid = itemTotal;
        itemRemaining = 0;
        if (row.projectPaid && itemTotal - loggedConverted > 1) {
          payments.push({
            id: `${row.id}-marked-paid`,
            itemId: row.id,
            itemTitle: row.text,
            date: "",
            kind: "marked-paid",
            incoming: true,
            note: "Marked as paid",
            amountCents: itemTotal - loggedConverted,
            originalAmountCents: Math.max(0, row.cents - Math.round(
              installments.reduce((sum, inst) => sum + convertMoney(inst.amount * 100, inst.currency, sourceCurrency, usdEgpRate), 0)
            )),
            originalCurrency: sourceCurrency,
            converted,
          });
        }
      } else {
        itemRemaining = Math.min(itemTotal, convertCents(row.remaining, sourceCurrency));
        itemPaid = Math.max(0, itemTotal - itemRemaining);
      }
    } else {
      const history = row.history || [];
      let rawPaid = 0;
      let rawDiscount = 0;
      for (const record of history) {
        const isDiscount = record.kind === "discount";
        const amount = convertCents(record.cents, sourceCurrency);
        if (isDiscount) rawDiscount += record.cents;
        else rawPaid += record.cents;
        payments.push({
          id: `${row.id}-${record.id}`,
          itemId: row.id,
          itemTitle: row.text,
          date: toIsoDate(record.date),
          kind: isDiscount ? "discount" : "payment",
          incoming: row.incoming,
          note: record.note || "",
          amountCents: amount,
          originalAmountCents: record.cents,
          originalCurrency: sourceCurrency,
          converted,
        });
      }
      itemDiscount = convertCents(rawDiscount, sourceCurrency);
      itemPaid = convertCents(rawPaid, sourceCurrency);
      itemRemaining = row.remaining <= 0 ? 0 : Math.max(0, itemTotal - itemPaid - itemDiscount);
    }

    const status = rowStatus(row);
    if (status === "paid") paidCount++;
    else if (status === "partial") partialCount++;
    else unpaidCount++;

    totalCents += itemTotal;
    paidCents += itemPaid;
    discountCents += itemDiscount;
    remainingCents += itemRemaining;

    const dueDate = toIsoDate(row.dueAt || row.projectDeadline);
    if (status !== "paid" && dueDate) openDueDates.push(dueDate);

    return {
      id: row.id,
      title: row.text,
      person: row.person,
      kindLabel: PAYMENT_TYPES[row.kind].label,
      incoming: row.incoming,
      status,
      dueDate,
      notes: row.notes,
      projectNotes: row.projectNotes,
      totalCents: itemTotal,
      paidCents: itemPaid,
      discountCents: itemDiscount,
      remainingCents: itemRemaining,
      originalCurrency: sourceCurrency,
      originalTotalCents: row.cents,
      originalRemainingCents: row.remaining,
      converted,
    };
  });

  payments.sort((a, b) => {
    if (!a.date && !b.date) return 0;
    if (!a.date) return 1;
    if (!b.date) return -1;
    return a.date.localeCompare(b.date);
  });

  openDueDates.sort();

  const overallStatus: InvoiceItemStatus =
    items.length > 0 && remainingCents <= 0
      ? "paid"
      : paidCents > 0 || discountCents > 0
        ? "partial"
        : "unpaid";

  const suggestedTitle =
    overallStatus === "paid"
      ? "Payment Receipt"
      : hasOutgoing && !hasIncoming
        ? "Payment Statement"
        : items.length > 1
          ? "Invoice Statement"
          : "Invoice";

  return {
    items,
    payments,
    totals: {
      totalCents,
      paidCents,
      discountCents,
      remainingCents,
      itemCount: items.length,
      paidCount,
      partialCount,
      unpaidCount,
      overallStatus,
    },
    currency,
    hasConversion,
    hasIncoming,
    hasOutgoing,
    suggestedTitle,
    suggestedDueDate: openDueDates[0] || "",
  };
}

export function formatInvoiceMoney(cents: number, currency: string) {
  return formatMoney(cents / 100, currency);
}

export function buildPdfFilename(invoiceNumber: string, recipient: string, title: string) {
  const parts = [invoiceNumber.trim() || title.trim() || "Invoice", recipient.trim()].filter(Boolean);
  return parts
    .join(" - ")
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim() || "Invoice";
}
