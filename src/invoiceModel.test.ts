import { describe, expect, test, beforeEach } from "vitest";
import type { Client, LedgerEntry, ProjectSummary } from "../platform/shared/contracts";
import {
  DEFAULT_INVOICE_ACCENT_COLOR,
  INVOICE_PROFILE_KEY,
  accentThemeVars,
  buildInvoiceData,
  buildPdfFilename,
  buildSourceRows,
  bumpInvoiceSequence,
  filterInvoiceRows,
  formatDisplayDate,
  formatExchangeRate,
  formatInvoiceNumber,
  hexToRgb,
  hsvToRgb,
  inferDefaultCurrency,
  parseShortDateToIso,
  readInvoiceProfile,
  rgbToHex,
  rgbToHsv,
  saveInvoiceProfile,
} from "./invoiceModel";

beforeEach(() => {
  localStorage.clear();
});

const clients: Client[] = [
  { id: 1, name: "Mom", email: "mom@example.com", phone: "0100111222" },
  { id: 2, name: "Acme", email: "billing@acme.test" },
];

const entries: LedgerEntry[] = [
  {
    id: "loan-1",
    kind: "lent",
    text: "Loan",
    person: "Mom",
    contactId: 1,
    currency: "EGP",
    cents: 40000,
    notes: "1. 200 OXI\n2. 100 NET\n3. 100 STOVE",
    history: [{ id: "h1", kind: "payment", cents: 20000, date: "2026-12-18", note: "Cash" }],
    dueAt: "2026-12-25T10:00:00.000Z",
    repeat: "",
  },
  {
    id: "client-paid",
    kind: "client",
    text: "Maintenance",
    person: "Acme",
    contactId: 2,
    currency: "USD",
    cents: 15000,
    notes: "",
    history: [
      { id: "h2", kind: "discount", cents: 1000, date: "2026-12-01", note: "Loyalty" },
      { id: "h3", kind: "payment", cents: 14000, date: "2026-12-02", note: "Wire" },
    ],
    dueAt: "",
    repeat: "",
  },
];

const projects: ProjectSummary[] = [
  {
    id: 10,
    name: "Storefront",
    url: "store.acme.test",
    clientId: 2,
    clientName: "Acme",
    price: "200",
    currency: "USD",
    paid: false,
    effectivePaid: false,
    priceValue: 200,
    remainingValue: 150,
    payments: [{ id: "p1", amount: 50, currency: "USD", label: "Deposit", date: "2026-12-05" }],
    start: "01/12/2026",
    deadline: "30/12/2026",
    notesList: [{ id: "n1", text: "Homepage redesign", done: true }],
  },
  {
    id: 11,
    name: "Removed Project",
    url: "",
    clientId: 2,
    clientName: "Acme",
    price: "500",
    currency: "USD",
    paid: false,
    effectivePaid: false,
    priceValue: 500,
    remainingValue: 500,
    removedFromPayments: true,
    payments: [],
    start: "01/12/2026",
    deadline: "30/12/2026",
    notesList: [],
  },
];

describe("invoiceModel", () => {
  test("builds rows excluding removed projects and computes paid/partial/unpaid totals accurately", () => {
    const rows = buildSourceRows(entries, projects, clients);
    expect(rows.map(r => r.text)).toEqual(["Loan", "Maintenance", "Storefront"]);

    const acmeRows = filterInvoiceRows(rows, { contact: "Acme", status: "all", direction: "receive" });
    expect(inferDefaultCurrency(acmeRows, "EGP")).toBe("USD");

    const data = buildInvoiceData(acmeRows, "USD", 50);
    expect(data.hasConversion).toBe(false);
    expect(data.totals).toEqual({
      totalCents: 35000,
      paidCents: 19000,
      discountCents: 1000,
      remainingCents: 15000,
      itemCount: 2,
      paidCount: 1,
      partialCount: 1,
      unpaidCount: 0,
      overallStatus: "partial",
    });
    expect(data.payments.map(p => `${p.date}:${p.kind}:${p.amountCents}`)).toEqual([
      "2026-12-01:discount:1000",
      "2026-12-02:payment:14000",
      "2026-12-05:payment:5000",
    ]);
    expect(data.suggestedDueDate).toBe("2026-12-30");
    expect(data.suggestedTitle).toBe("Invoice Statement");
  });

  test("filters paid vs unpaid and adapts document title to Payment Receipt when settled", () => {
    const rows = buildSourceRows(entries, projects, clients);
    const paidOnly = filterInvoiceRows(rows, { contact: "Acme", status: "paid", direction: "all" });
    expect(paidOnly).toHaveLength(1);
    const receipt = buildInvoiceData(paidOnly, "USD", 50);
    expect(receipt.totals.remainingCents).toBe(0);
    expect(receipt.totals.overallStatus).toBe("paid");
    expect(receipt.suggestedTitle).toBe("Payment Receipt");

    const unpaidOnly = filterInvoiceRows(rows, { contact: "Acme", status: "unpaid", direction: "all" });
    expect(unpaidOnly.map(r => r.text)).toEqual(["Storefront"]);
  });

  test("converts mixed USD and EGP entries cleanly using exchange rate", () => {
    const rows = buildSourceRows(entries, projects, clients);
    const mixed = buildInvoiceData(rows, "USD", 50);
    expect(mixed.hasConversion).toBe(true);
    // Mom Loan: E£400 / 50 = $8 total, $4 paid, $4 remaining; Acme: $350 total, $190 paid, $10 discount, $150 remaining.
    expect(mixed.totals.totalCents).toBe(35800);
    expect(mixed.totals.paidCents).toBe(19400);
    expect(mixed.totals.discountCents).toBe(1000);
    expect(mixed.totals.remainingCents).toBe(15400);
  });

  test("persists invoice profile, custom color/logo, dd/mm/yy dates, and increments sequence on export", () => {
    const initial = readInvoiceProfile(2026);
    expect(formatInvoiceNumber(initial)).toBe("INV-2026-001");
    expect(initial.accentColor).toBe(DEFAULT_INVOICE_ACCENT_COLOR);
    expect(initial.showLogo).toBe(true);
    saveInvoiceProfile({
      ...initial,
      senderName: "Abdo Studio",
      accentColor: "#2563eb",
      logoDataUrl: "data:image/png;base64,abc",
      template: "bold",
    });
    const reloaded = readInvoiceProfile(2026);
    expect(reloaded).toMatchObject({
      senderName: "Abdo Studio",
      accentColor: "#2563eb",
      logoDataUrl: "data:image/png;base64,abc",
      template: "bold",
      nextSequence: 1,
    });

    const bumped = bumpInvoiceSequence(reloaded, formatInvoiceNumber({ ...reloaded, lastYear: new Date().getFullYear() }));
    expect(bumped.nextSequence).toBe(2);
    expect(JSON.parse(localStorage.getItem(INVOICE_PROFILE_KEY)!).nextSequence).toBe(2);

    expect(formatDisplayDate("2026-12-18")).toBe("18/12/26");
    expect(formatDisplayDate("29/12/2026")).toBe("29/12/26");
    expect(parseShortDateToIso("16/01/27")).toBe("2027-01-16");
    expect(parseShortDateToIso("31/02/26")).toBeNull();
    expect(formatExchangeRate(54.156937)).toBe("E£54.16");
    expect(buildPdfFilename("INV-2026-001", "Mom / Home", "Invoice")).toBe("INV-2026-001 - Mom Home");

    const rgb = hexToRgb("#2563eb");
    const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    const roundtrip = hsvToRgb(hsv.h, hsv.s, hsv.v);
    expect(Math.abs(roundtrip.r - rgb.r)).toBeLessThanOrEqual(4);
    expect(rgbToHex(37, 99, 235)).toBe("#2563eb");
    expect(accentThemeVars("#fef08a")["--inv-banner-ink"]).toBe("#0f172a");
    expect(accentThemeVars("#2563eb")["--inv-banner-ink"]).toBe("#ffffff");
  });
});
