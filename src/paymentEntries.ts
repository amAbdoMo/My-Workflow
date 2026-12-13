import { useState, useEffect } from "react";
import type { LedgerEntry } from "../platform/shared/contracts";
import { PAYMENTS_KEY, PAYMENT_TYPES, balanceCents } from "../platform/shared/paymentModel";

// Keep the two stored loan kinds readable by older clients, with one choice in the UI.
export function categoryOf<T extends keyof typeof PAYMENT_TYPES>(kind: T) {
  return kind === "borrowed" ? "lent" : kind;
}

export const entryTypes = (Object.keys(PAYMENT_TYPES) as (keyof typeof PAYMENT_TYPES)[])
  .filter(kind => kind !== "project" && kind !== "borrowed")
  .map(value => ({ value, label: PAYMENT_TYPES[value].label }));

export function readEntries(): LedgerEntry[] {
  const entries = JSON.parse(localStorage.getItem(PAYMENTS_KEY) || "[]");
  if (!Array.isArray(entries) || !entries.every((entry) =>
    entry?.id && entry.kind !== "project" && Object.hasOwn(PAYMENT_TYPES, entry.kind) &&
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

export function usePaymentEntries() {
  const state = useState(loadEntries);
  const [, setEntries] = state;
  useEffect(() => {
    const reload = () => setEntries(loadEntries());
    window.addEventListener("wizard-remote-sync", reload);
    window.addEventListener("wizard-contact-renamed", reload);
    window.addEventListener("storage", reload);
    return () => {
      window.removeEventListener("wizard-remote-sync", reload);
      window.removeEventListener("wizard-contact-renamed", reload);
      window.removeEventListener("storage", reload);
    };
  }, [setEntries]);
  return state;
}
