export interface Installment { id: string; amount: number; currency: string; label: string; date: string }
export interface ProjectBalance { currency?: string; price?: string | number; paid?: boolean; payments?: Installment[] }

const FALLBACK_USD_EGP_RATE = 50;
const CURRENCIES = {
  USD: { code: "USD", label: "USD", symbol: "$" },
  EGP: { code: "EGP", label: "EGP", symbol: "E£" },
};

function parsePrice(value: unknown) {
  const numeric = String(value || "").replace(/[^0-9.-]/g, "");
  const amount = Number.parseFloat(numeric);
  return Number.isFinite(amount) ? amount : 0;
}

function detectPriceCurrency(value: unknown) {
  const normalized = String(value || "").trim().toUpperCase();
  if (!normalized) return null;
  if (normalized.includes("E£") || normalized.includes("EGP")) return "EGP";
  if (normalized.includes("$") || normalized.includes("USD")) return "USD";
  return null;
}

function normalizeCurrency(currency: unknown, price: unknown = "") {
  if (currency === "USD" || currency === "EGP") return currency;
  return detectPriceCurrency(price) || "USD";
}

function formatMoney(value: number, currency = "USD") {
  const safeCurrency = normalizeCurrency(currency);
  const formattedValue = new Intl.NumberFormat("en-US", {
    maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
  }).format(value);

  return `${CURRENCIES[safeCurrency].symbol}${formattedValue}`;
}

function maskMoney(currency = "USD") {
  return `${CURRENCIES[normalizeCurrency(currency)].symbol}******`;
}

function convertMoney(value: number, fromCurrency: string, toCurrency: string, usdEgpRate: number) {
  const from = normalizeCurrency(fromCurrency);
  const to = normalizeCurrency(toCurrency);
  const rate = Number.isFinite(usdEgpRate) && usdEgpRate > 0 ? usdEgpRate : FALLBACK_USD_EGP_RATE;

  if (from === to) return value;
  if (from === "USD" && to === "EGP") return value * rate;
  if (from === "EGP" && to === "USD") return value / rate;
  return value;
}

// ----- installment payments (partial client payments, EGP + USD) -----
function normalizePayments(payments: unknown): Installment[] {
  if (!Array.isArray(payments)) return [];
  return payments
    .map((payment, index) => ({
      id: payment?.id || `pay-${index}`,
      amount: Number(payment?.amount),
      currency: normalizeCurrency(payment?.currency),
      label: String(payment?.label || ""),
      date: String(payment?.date || ""),
    }))
    .filter((payment) => Number.isFinite(payment.amount) && payment.amount > 0);
}

function getPaymentSummary(site: ProjectBalance, usdEgpRate: number) {
  const currency = normalizeCurrency(site?.currency, site?.price);
  const priceValue = parsePrice(site?.price);
  const payments = normalizePayments(site?.payments);
  const paidTotal = payments.reduce(
    (sum, payment) => sum + convertMoney(payment.amount, payment.currency, currency, usdEgpRate),
    0
  );
  const remaining = Math.max(0, priceValue - paidTotal);
  const percentPaid = priceValue > 0 ? Math.min(100, Math.max(0, (paidTotal / priceValue) * 100)) : 0;
  const effectivePaid = Boolean(site?.paid) || (priceValue > 0 && remaining <= 0.005);
  const status = effectivePaid ? "paid" : paidTotal > 0 ? "partial" : "unpaid";
  return { currency, priceValue, payments, paidTotal, remaining, percentPaid, effectivePaid, status };
}

const PAYMENTS_KEY = "wizard-schedules-payments";

const PAYMENT_TYPES = {
  client: { label: "Client payment", incoming: true },
  collaborator: { label: "Collaborator payment", incoming: false },
  refund: { label: "Refund", incoming: true },
  lent: { label: "Loan", incoming: true },
  borrowed: { label: "Loan", incoming: false },
  bill: { label: "Bill", incoming: false },
  project: { label: "Project", incoming: true },
};

export type PaymentDirection = "pay" | "receive";

export function isIncoming(entry: { kind: keyof typeof PAYMENT_TYPES; direction?: PaymentDirection; collaboratorDirection?: PaymentDirection }) {
  if (entry.kind === "project") return true;
  const direction = entry.direction ?? (entry.kind === "collaborator" ? entry.collaboratorDirection : undefined);
  return direction ? direction === "receive" : PAYMENT_TYPES[entry.kind]?.incoming;
}

function balanceCents(entry: { cents: number; history: { cents: number }[] }) {
  const applied = entry.history.reduce((sum, item) => sum + item?.cents, 0);
  return entry.cents - applied;
}

export {
  PAYMENTS_KEY, PAYMENT_TYPES, balanceCents,
  CURRENCIES, FALLBACK_USD_EGP_RATE, normalizeCurrency, detectPriceCurrency,
  formatMoney, maskMoney, convertMoney, normalizePayments, getPaymentSummary,
};
