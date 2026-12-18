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
export const DEFAULT_INVOICE_ACCENT_COLOR = "#0f9f78";
export const DEFAULT_INVOICE_LOGO = "./workflowy-icon-192.png";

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
  accentColor: string;
  logoDataUrl: string;
  showLogo: boolean;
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

export const INVOICE_COLOR_PRESETS = [
  "#0f9f78", "#2563eb", "#6d28d9", "#c026d3", "#dc2626", "#ea580c", "#ca8a04", "#16a34a",
  "#0d9488", "#0284c7", "#4f46e5", "#9333ea", "#be123c", "#78350f", "#1e293b", "#475569",
] as const;

export const INVOICE_TEMPLATES: { value: InvoiceTemplate; label: string; hint: string }[] = [
  { value: "modern", label: "Modern", hint: "Accent bar & KPI cards" },
  { value: "minimal", label: "Minimal", hint: "Clean classic ledger" },
  { value: "bold", label: "Bold", hint: "Full header banner" },
];

export function normalizeHexColor(value: unknown, fallback = DEFAULT_INVOICE_ACCENT_COLOR): string {
  if (typeof value !== "string") return fallback;
  const cleaned = value.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned.split("").map(ch => ch + ch).join("");
    return `#${expanded.toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toLowerCase()}`;
  }
  return fallback;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const safe = normalizeHexColor(hex).slice(1);
  return {
    r: Number.parseInt(safe.slice(0, 2), 16),
    g: Number.parseInt(safe.slice(2, 4), 16),
    b: Number.parseInt(safe.slice(4, 6), 16),
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[clamp(r), clamp(g), clamp(b)].map(v => v.toString(16).padStart(2, "0")).join("")}`;
}

export function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  let h = 0;
  if (delta > 0) {
    if (max === rn) h = 60 * (((gn - bn) / delta) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / delta + 2);
    else h = 60 * ((rn - gn) / delta + 4);
  }
  if (h < 0) h += 360;
  const s = max === 0 ? 0 : (delta / max) * 100;
  const v = max * 100;
  return { h: Math.round(h), s: Math.round(s), v: Math.round(v) };
}

export function hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  const hh = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const vn = Math.max(0, Math.min(100, v)) / 100;
  const c = vn * sn;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = vn - c;
  let r1 = 0, g1 = 0, b1 = 0;
  if (hh < 60) [r1, g1, b1] = [c, x, 0];
  else if (hh < 120) [r1, g1, b1] = [x, c, 0];
  else if (hh < 180) [r1, g1, b1] = [0, c, x];
  else if (hh < 240) [r1, g1, b1] = [0, x, c];
  else if (hh < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

export function isLightColor(hex: string): boolean {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const lum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return lum > 0.56;
}

export function accentThemeVars(hexColor: string): Record<string, string> {
  const accent = normalizeHexColor(hexColor);
  const { r, g, b } = hexToRgb(accent);
  const light = isLightColor(accent);
  const mix = (weight: number) => rgbToHex(
    r * weight + 255 * (1 - weight),
    g * weight + 255 * (1 - weight),
    b * weight + 255 * (1 - weight),
  );
  // Ensure text on white background stays legible even if a very light accent is chosen.
  const textAccent = light ? rgbToHex(r * 0.48, g * 0.48, b * 0.48) : accent;
  return {
    "--inv-accent": accent,
    "--inv-accent-text": textAccent,
    "--inv-accent-soft": mix(0.09),
    "--inv-accent-border": mix(0.32),
    "--inv-banner-ink": light ? "#0f172a" : "#ffffff",
    "--inv-banner-muted": light ? "rgb(15 23 42 / 72%)" : "rgb(255 255 255 / 84%)",
    "--inv-banner-pill-bg": light ? "rgb(15 23 42 / 10%)" : "rgb(255 255 255 / 18%)",
    "--inv-banner-pill-border": light ? "rgb(15 23 42 / 22%)" : "rgb(255 255 255 / 35%)",
  };
}

export function defaultInvoiceProfile(year = new Date().getFullYear()): InvoiceProfile {
  return {
    senderName: "",
    senderDetails: "",
    footerNote: "Thank you for your business.",
    accent: "mint",
    accentColor: DEFAULT_INVOICE_ACCENT_COLOR,
    logoDataUrl: "",
    showLogo: true,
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
    const presetHex = INVOICE_ACCENTS.find(item => item.value === accent)?.color ?? DEFAULT_INVOICE_ACCENT_COLOR;
    const accentColor = typeof raw.accentColor === "string"
      ? normalizeHexColor(raw.accentColor, presetHex)
      : presetHex;
    const template = INVOICE_TEMPLATES.some(item => item.value === raw.template) ? raw.template : fallback.template;
    const savedYear = Number.isInteger(raw.lastYear) && raw.lastYear >= 2000 ? raw.lastYear : year;
    const savedSeq = Number.isInteger(raw.nextSequence) && raw.nextSequence >= 1 ? raw.nextSequence : 1;
    const nextSequence = savedYear === year ? savedSeq : 1;
    const logoDataUrl = typeof raw.logoDataUrl === "string" && raw.logoDataUrl.startsWith("data:image/")
      ? raw.logoDataUrl
      : "";
    return {
      senderName: typeof raw.senderName === "string" ? raw.senderName : fallback.senderName,
      senderDetails: typeof raw.senderDetails === "string" ? raw.senderDetails : fallback.senderDetails,
      footerNote: typeof raw.footerNote === "string" ? raw.footerNote : fallback.footerNote,
      accent,
      accentColor,
      logoDataUrl,
      showLogo: typeof raw.showLogo === "boolean" ? raw.showLogo : true,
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
    return `${day}/${month}/${year.slice(-2)}`;
  }
  const slash = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (slash) {
    const day = slash[1].padStart(2, "0");
    const month = slash[2].padStart(2, "0");
    const year = slash[3].slice(-2).padStart(2, "0");
    return `${day}/${month}/${year}`;
  }
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return trimmed;
  return formatDisplayDate(localIsoDate(new Date(parsed)));
}

export function parseShortDateToIso(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const match = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function formatExchangeRate(rate: number): string {
  const safe = Number.isFinite(rate) && rate > 0 ? rate : 50;
  return formatMoney(Math.round(safe * 100) / 100, "EGP");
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
