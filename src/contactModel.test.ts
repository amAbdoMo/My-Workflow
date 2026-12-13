import type { Client, LedgerEntry, ProjectSummary } from "../platform/shared/contracts";
import { PAYMENTS_KEY } from "../platform/shared/paymentModel";
import { CLIENTS_KEY, deletionBlock, directory, contactIndex, saveContact } from "./contactModel";

const ada: Client = { id: 7, name: "Ada" };
const bill: LedgerEntry = {
  id: "sale", text: "Hosting", person: " ADA ", kind: "bill", currency: "EGP",
  cents: 10000, dueAt: "2027-01-01", repeat: "monthly", notes: "invoice",
  history: [{ id: "1", kind: "payment", cents: 2500, date: "2026-01-01", note: "" }],
};
const site: ProjectSummary = {
  id: "p", name: "Store", clientId: "7", clientName: "Ada", price: "20", priceValue: 20,
  effectivePaid: false, remainingValue: 15, payments: [], notesList: [], url: "", start: "", deadline: "",
  currency: "USD", paid: false,
};
afterEach(() => localStorage.clear());

test("uses project IDs, unique legacy names and explicit contact IDs without double counting", () => {
  const loan: LedgerEntry = { ...bill, kind: "lent", contactId: "7", person: "Old name", history: [] };
  const [result] = directory([ada], [site, { ...site, id: "q", removedFromPayments: true },
    { ...site, id: "r", effectivePaid: true }], [bill, loan, { ...bill, contactId: "99" }], "USD", 50);
  expect(result.receive).toBe(1700);
  expect(result.pay).toBe(150);
  expect(result.projects).toHaveLength(3);
  expect(result.entries).toEqual([bill, loan]);
  const duplicate = [ada, { ...ada, id: 8 }];
  expect(contactIndex(duplicate).named(bill.person)).toBeUndefined();
  expect(directory(duplicate, [], [bill], "USD", 50).every(r => !r.pay)).toBe(true);
});

test("renaming keeps the payment history, reminder and project link intact", () => {
  const other = { ...bill, id: "b", person: "Bob" };
  localStorage.setItem(PAYMENTS_KEY, JSON.stringify([bill, other]));
  const next = saveContact([ada], { original: ada, value: { ...ada, name: "Nora", category: "Friends" } });
  const payments = JSON.parse(localStorage.getItem(PAYMENTS_KEY)!);
  expect(payments).toEqual([{ ...bill, contactId: 7, person: "Nora" }, other]);
  expect(directory(next, [site], payments, "USD", 50)[0].projects).toHaveLength(1);
  expect(() => saveContact(next, { value: { id: 9, name: " nora " } })).toThrow(/already/);
  expect(JSON.parse(localStorage.getItem(CLIENTS_KEY)!)).toEqual(next);
});

test("protects linked contacts even with settled entries, project drafts or unreadable payments", () => {
  expect(deletionBlock(ada, [], [])).toBe("");
  expect(deletionBlock(ada, [], null)).toBeTruthy();
  expect(deletionBlock(ada, [], [], "7")).toBeTruthy();
  expect(deletionBlock(ada, [site], [])).toBeTruthy();
  expect(deletionBlock(ada, [], [{ ...bill, cents: 2500 }])).toBeTruthy();
  expect(deletionBlock(ada, [], [{ ...bill, person: "Old", contactId: 7 }])).toBeTruthy();
});
