import type { LedgerEntry } from "../platform/shared/contracts";
import { PAYMENTS_KEY, PAYMENT_TYPES, balanceCents } from "../platform/shared/paymentModel";

export const entryTypes = Object.entries(PAYMENT_TYPES).filter(([key]) => key !== "project");

export function readEntries(): LedgerEntry[] {
  const entries = JSON.parse(localStorage.getItem(PAYMENTS_KEY) || "[]");
  if (!Array.isArray(entries) || !entries.every((entry) =>
    entry?.id && entryTypes.some(([kind]) => kind === entry.kind) &&
    typeof entry.text === "string" && typeof entry.person === "string" &&
    Array.isArray(entry.history) && Number.isSafeInteger(balanceCents(entry))
  )) throw new Error("Invalid payment data");
  return entries;
}

export function loadEntries() {
  try {
    return readEntries();
  } catch {
    return null;
  }
}
