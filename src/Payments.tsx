import { Check } from "lucide-react";
import { contactIndex } from "./contactModel";
import { PrivateAmount, PrivateText } from "./PrivateText";
import type { ProjectSummary, Id, LedgerEntry, Client, Reminder } from "../platform/shared/contracts";

type ReminderTarget = Partial<Reminder> & { text: string };
type ChangeReminder = (reminder: Reminder) => void;
type LedgerRow = (LedgerEntry & { remaining: number; original: LedgerEntry }) | (ReturnType<typeof projectRow> & { history?: never; notes?: never });
interface ReminderProps {
  openReminder(entry: ReminderTarget, change: ChangeReminder): void;
  formatDueLabel(date: string): string;
}
interface EditorProps {
  entry: LedgerEntry;
  onSave(next: LedgerEntry): boolean;
  reminderProps: ReminderProps;
}
interface PaymentProps extends ReminderProps {
  currency: string;
  usdEgpRate: number;
  currencyControls: React.ReactNode;
  rateLabel: string;
  projects: ProjectSummary[];
  clients: Client[];
  moneyVisible: boolean;
  toggleMoney(): void;
  openProject(id: Id): void;
  setProjectRemoved(id: Id, removed: boolean): void;
  setProjectReminder(id: Id, reminder: Reminder): void;
  selected: LedgerEntry | null;
  setSelected(entry: LedgerEntry | null): void;
}
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { WorkspaceDialog, WorkspaceHeading, WorkspaceIcon, WorkspaceSummary } from "./WorkspaceNavigation";
import RemovalDialog from "./RemovalDialog";
import WorkspaceSelect from "./WorkspaceSelect";
import WorkspaceDatePicker from "./WorkspaceDatePicker";
import { formatShortDate } from "./dateFormat";
import { MintSky } from "./MintStarfield";
import { CURRENCIES, balanceCents, convertMoney, formatMoney, isIncoming, PAYMENTS_KEY, PAYMENT_TYPES } from "../platform/shared/paymentModel";
import { categoryOf, entryTypes, usePaymentEntries, readEntries } from "./paymentEntries";
import { apiFetch } from "./api";
import { displayDate, readProducts, type Product, type Renewal } from "./productModel";
import ProductLicenses from "./ProductLicenses";
import { NoteEditor, NotePeek, NoteText } from "./PaymentNotes";
import PaymentInvoiceModal from "./PaymentInvoice";
import type { InvoiceDirectionFilter, InvoiceStatusFilter } from "./invoiceModel";

const noReminder = { dueAt: "", repeat: "" };
const directions = [
  { value: "receive", label: "To receive" },
  { value: "pay", label: "To pay" },
] as const;

function parseCents(value: string) {
  const amount = value.trim().replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x660))
    .replaceAll("٫", ".").replaceAll("٬", ",");
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(amount)) return 0;
  const [whole, fractional = ""] = amount.replaceAll(",", "").split(".");
  const cents = Number(whole + fractional.padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : 0;
}

function localDate() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function projectRow(site: ProjectSummary) {
  return {
    id: `project-payment-${site.id}`,
    projectId: site.id,
    removed: Boolean(site.removedFromPayments),
    kind: "project" as const,
    person: site.clientName,
    text: site.name,
    projectNotes: site.notesList,
    currency: site.currency,
    cents: Math.round(site.priceValue * 100),
    remaining: site.effectivePaid ? 0 : site.remainingValue * 100,
    ...site.paymentReminder,
  };
}

function RowNotes({ row }: { row: LedgerRow }) {
  if (row.kind === "project") {
    if (!row.projectNotes.length) return null;
    return <NotePeek title={row.text}>
      {row.projectNotes.map(note => (
        <div key={note.id} className="note-record project-note-record" data-done={note.done}>
          <span className="note-check">{note.done && <Check/>}</span>
          <NoteText text={note.text}/>
        </div>
      ))}
    </NotePeek>;
  }
  const records = row.history.filter(item => item.note?.trim());
  if (!row.notes?.trim() && !records.length) return null;
  return <NotePeek title={row.text}>
    {row.notes && <NoteText text={row.notes}/>}
    {records.reverse().map(item => <div key={item.id} className="note-record">
      <small>{item.kind === "discount" ? "Discount" : "Payment"} · {formatShortDate(item.date)}</small>
      <NoteText text={item.note}/>
    </div>)}
  </NotePeek>;
}

interface BalanceProps {
  rows: LedgerRow[];
  currency: string;
  usdEgpRate: number;
  direction: typeof directions[number];
  selected: boolean;
  onToggle: () => void;
  showBreakdown: boolean;
}

function money(cents: number, currency: string) {
  return <PrivateAmount value={formatMoney(cents / 100, currency)} />;
}

function BalanceCard({ rows, direction, selected, onToggle, currency, usdEgpRate, showBreakdown }: BalanceProps) {
  const incoming = direction.value === "receive";
  let total = 0, remaining = 0, discounts = 0, open = 0, count = 0;
  for (const row of rows) {
    if (isIncoming(row) !== incoming) continue;
    count++;
    if (row.remaining > 0) open++;
    // Convert unrounded amounts in cents and round only when displaying the combined balance.
    const convert = (cents: number) => convertMoney(cents, row.currency, currency, usdEgpRate);
    remaining += convert(row.remaining);
    if (showBreakdown) {
      total += convert(row.cents);
      for (const item of row.history || []) {
        if (item.kind === "discount") discounts += convert(item.cents);
      }
    }
  }
  return (
    <div role="group" aria-label={direction.label} className={incoming ? "ledger-total mint-feature" : "ledger-total ledger-out"}>
      {incoming && <MintSky layer="feature" scene="payments" />}
      <button type="button" className="ledger-total-head" aria-pressed={selected} onClick={onToggle}>
        <WorkspaceIcon name={selected ? "check" : incoming ? "incoming" : "outgoing"} />
        <span>{direction.label}</span>
      </button>
      <span className="ledger-amounts">
        <strong>{money(remaining, currency)}</strong>
      </span>
      <small className="ledger-count">{open} open</small>
      {showBreakdown && count > 0 && (
        <small className="ledger-summary">
          <span>Total {money(total, currency)}</span>
          <span>{incoming ? "Received" : "Paid"} {money(Math.max(0, total - remaining - discounts), currency)}</span>
          {discounts > 0 && <span>Discounts {money(discounts, currency)}</span>}
        </small>
      )}
    </div>
  );
}

function formatRepeatLabel(repeat: string) {
  if (!repeat) return "";
  if (repeat === "30min") return "Every 30m";
  return repeat[0].toUpperCase() + repeat.slice(1);
}

function ReminderButton({ entry, onChange, openReminder, formatDueLabel }: ReminderProps & { entry: ReminderTarget; onChange: ChangeReminder }) {
  const overdue = entry.dueAt && Date.parse(entry.dueAt) <= Date.now();
  const label = entry.dueAt ? formatDueLabel(entry.dueAt) : "Set reminder";
  return (
    <button type="button" className={overdue ? "ledger-reminder ledger-late" : "ledger-reminder"}
      aria-label={`${label} for ${entry.text || "new entry"}`} onClick={() => openReminder(entry, onChange)}>
      <WorkspaceIcon name="bell" />
      <span className="ledger-reminder-copy">
        <span>{label}</span>
        {entry.repeat && <small className="ledger-repeat-pill">{formatRepeatLabel(entry.repeat)}</small>}
      </span>
    </button>
  );
}

function EntryForm({ entry, people, onSave, onCancel, reminderProps }: EditorProps & { people: string[]; onCancel(): void }) {
  const [draft, setDraft] = useState<LedgerEntry & { amount: string }>({
    ...entry, amount: entry.cents ? String(entry.cents / 100) : "",
    kind: categoryOf(entry.kind),
    direction: entry.id ? (isIncoming(entry) ? "receive" : "pay") : entry.direction,
  });
  const [error, setError] = useState("");
  const applied = entry.cents - balanceCents(entry);
  const direction = isIncoming(draft) ? "receive" : "pay";
  function change(fields: Partial<typeof draft>) {
    setDraft((current) => ({ ...current, ...fields }));
    setError("");
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const { amount, ...values } = draft;
    const cents = parseCents(amount);
    if (!values.person.trim() || !values.text.trim()) return setError("Enter a name and description.");
    if (!cents) return setError("Enter a positive amount with up to two decimal places.");
    if (cents < applied) return setError("The total must cover the payments and discounts already recorded.");
    const kind = values.kind === "lent" && direction === "pay" ? "borrowed" : values.kind;
    onSave({ ...values, kind, direction, text: values.text.trim(), person: values.person.trim(), notes: values.notes.trim(), cents,
      collaboratorDirection: kind === "collaborator" ? direction : undefined });
  }

  return (
    <form className="ledger-form" onSubmit={submit}>
      <div className="ledger-form-pair ledger-category">
        <label>Type
          <WorkspaceSelect label="Type" value={draft.kind} options={entryTypes}
            onChange={kind => change({ kind: kind as LedgerEntry["kind"] })}/>
        </label>
        <label>Direction
          <span className={`ledger-direction${direction === "pay" ? " ledger-out" : ""}`}>
            <WorkspaceIcon name={direction === "pay" ? "outgoing" : "incoming"}/>
            <WorkspaceSelect label="Direction" value={direction} options={[...directions]}
              onChange={value => change({ direction: value === "receive" ? "receive" : "pay" })}/>
          </span>
        </label>
      </div>
      {draft.kind === "lent" && <p className="ledger-loan-hint">
        {direction === "receive" ? "They borrowed from you and owe you the balance." : "You borrowed from them and owe them the balance."}
      </p>}
      <label>Contact
        <WorkspaceSelect sensitive editable label="Contact" value={draft.person}
          onChange={person => change({ person })} options={people.map(name => ({ value: name, label: name }))} />
      </label>
      <label>Description
        <input dir="auto" required value={draft.text} onChange={(event) => change({ text: event.target.value })} />
      </label>
      <div className="ledger-form-pair">
        <label>Total amount
          <input className="private-input" inputMode="decimal" placeholder="0.00" required value={draft.amount} onChange={(event) => change({ amount: event.target.value })} />
        </label>
        <label>Currency
          <WorkspaceSelect label="Currency" value={draft.currency} disabled={applied > 0}
            onChange={currency => change({ currency })} options={Object.values(CURRENCIES).map(({ code, label }) => ({ value: code, label }))} />
        </label>
      </div>
      <NoteEditor value={draft.notes ?? ""} onChange={notes => change({ notes })}/>
      {(!applied || parseCents(draft.amount) > applied) && (
        <ReminderButton entry={draft} onChange={change} {...reminderProps} />
      )}
      {error && <p className="ledger-error" role="alert">{error}</p>}
      <div className="modal-actions">
        {entry.id && <button type="button" className="secondary-action" onClick={onCancel}>Cancel edit</button>}
        <button type="submit" className="primary-action">{entry.id ? "Save changes" : "Save entry"}</button>
      </div>
    </form>
  );
}

function EntryDetails({ entry, onSave, onEdit, onDelete, onInvoice, reminderProps }: EditorProps & { onEdit(): void; onDelete(): void; onInvoice(): void }) {
  const [kind, setKind] = useState("payment");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(localDate);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const remaining = balanceCents(entry);
  const incoming = isIncoming(entry);
  const paid = entry.history.filter((item) => item.kind === "payment").reduce((sum, item) => sum + item.cents, 0);
  const discount = entry.cents - remaining - paid;
  const display = (cents: number) => money(cents, entry.currency);

  function record(event: React.FormEvent) {
    event.preventDefault();
    const cents = parseCents(amount);
    if (!cents || cents > remaining) return setError("Enter a positive amount up to the remaining balance.");
    const item = { id: crypto.randomUUID(), kind, cents, date, note: note.trim() };
    if (onSave({ ...entry, history: [...entry.history, item] })) {
      setNote("");
      setAmount("");
      setKind("payment");
      setError("");
    }
  }

  function remove() {
    if (confirm === "entry") return onDelete();
    onSave({ ...entry, history: entry.history.filter((item) => item.id !== confirm) });
    setConfirm(null);
  }

  return (
    <>
      <div className="ledger-info">
        <strong><PrivateText value={entry.person} label="contact" /></strong>
        <span>{PAYMENT_TYPES[entry.kind].label} · {incoming ? "To receive" : "To pay"}</span>
        {entry.notes && <NoteText text={entry.notes}/>}
      </div>
      <dl className="ledger-breakdown">
        <div><dt>Total</dt><dd>{display(entry.cents)}</dd></div>
        <div><dt>{incoming ? "Received" : "Paid"}</dt><dd>{display(paid)}</dd></div>
        {discount > 0 && <div><dt>Discounts</dt><dd>{display(discount)}</dd></div>}
        <div><dt>{remaining ? "Remaining" : "Settled"}</dt><dd>{display(remaining)}</dd></div>
      </dl>
      {confirm ? (
        <div className="ledger-confirm" role="alert">
          <strong>{confirm === "entry" ? "Delete this entry and its history?" : "Remove this record and update the balance?"}</strong>
          <div className="modal-actions">
            <button type="button" onClick={() => setConfirm(null)}>Cancel</button>
            <button type="button" className="danger-action" onClick={remove}>Confirm deletion</button>
          </div>
        </div>
      ) : (
        <>
          {remaining > 0 && (
            <>
              <ReminderButton entry={entry} onChange={(reminder) => onSave({ ...entry, ...reminder })} {...reminderProps} />
              <form className="ledger-form ledger-record" onSubmit={record}>
                <div className="ledger-form-pair">
                  <label>Record
                    <WorkspaceSelect label="Record" value={kind} onChange={setKind} options={[
                      { value: "payment", label: incoming ? "Received" : "Paid" },
                      { value: "discount", label: "Discount" },
                    ]} />
                  </label>
                  <label>Date<WorkspaceDatePicker label="Date" value={date} max={localDate()} required onChange={setDate} /></label>
                </div>
                <div className="ledger-form-pair">
                  <label>Amount ({entry.currency})
                    <input className="private-input" inputMode="decimal" placeholder="0.00" required value={amount} onChange={(event) => { setAmount(event.target.value); setError(""); }} />
                  </label>
                  <button type="button" className="secondary-action" onClick={() => { setAmount(String(remaining / 100)); setError(""); }}>Full balance</button>
                </div>
                <details className="record-note">
                  <WorkspaceSummary icon="notes">{note ? "Record note" : "Add a note"}</WorkspaceSummary>
                  <NoteEditor label="Note (optional)" value={note} onChange={setNote}/>
                </details>
                {error && <p className="ledger-error" role="alert">{error}</p>}
                <button className="primary-action" type="submit">{kind === "payment" ? "Record payment" : "Apply discount"}</button>
              </form>
            </>
          )}
          {entry.history.length > 0 && (
            <details className="ledger-history-card" open={remaining === 0 || undefined}>
              <WorkspaceSummary icon="history">
                <span>History · {entry.history.length}</span>
                <span className="ledger-history-pill">{display(paid + discount)}</span>
              </WorkspaceSummary>
              <div className="ledger-history-list">
                {entry.history.slice().reverse().map((item) => (
                  <div key={item.id} className="ledger-history-row">
                    <div className="ledger-history-main">
                      <span className="ledger-history-meta">
                        <strong className={item.kind === "discount" ? "ledger-history-tag ledger-history-discount" : "ledger-history-tag"}>
                          {item.kind === "discount" ? "Discount" : incoming ? "Received" : "Paid"}
                        </strong>
                        <small>{formatShortDate(item.date)}</small>
                      </span>
                      {item.note && <NoteText text={item.note} />}
                    </div>
                    <b className="ledger-history-amt">{display(item.cents)}</b>
                    <button type="button" className="icon-action ledger-history-del" aria-label={`Remove ${item.kind} from ${item.date}`} onClick={() => setConfirm(item.id)}>
                      <WorkspaceIcon name="trash" />
                    </button>
                  </div>
                ))}
              </div>
            </details>
          )}
          <button type="button" className="secondary-action ledger-drawer-invoice" onClick={onInvoice}>
            <WorkspaceIcon name="invoice" />Export invoice PDF
          </button>
          <div className="modal-actions">
            <button type="button" className="danger-action" onClick={() => setConfirm("entry")}>Delete entry</button>
            <button type="button" className="secondary-action" onClick={onEdit}>Edit entry</button>
          </div>
        </>
      )}
    </>
  );
}

export default function Payments({ projects, clients, currency, usdEgpRate, currencyControls, rateLabel, moneyVisible, toggleMoney, openProject, openReminder, formatDueLabel, setProjectRemoved, setProjectReminder, selected, setSelected }: PaymentProps) {
  const [entries, setEntries] = usePaymentEntries();
  const [renewals, setRenewals] = useState<Renewal[]>([]);
  const [renewal, setRenewal] = useState<{ product: Product; suffix: string }>();
  const [renewalError, setRenewalError] = useState(false);
  useEffect(() => {
    if (renewal) return;
    let active = true;
    const reload = () => apiFetch<Renewal[]>("/api/updates/renewals").then(items => {
      if (active) { setRenewals(items); setRenewalError(false); }
    }).catch(() => { if (active) setRenewalError(true); });
    void reload();
    window.addEventListener("focus", reload);
    return () => { active = false; window.removeEventListener("focus", reload); };
  }, [renewal]);
  const [removing, setRemoving] = useState<ReturnType<typeof projectRow> | LedgerEntry | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const closePayment = useRef<HTMLButtonElement>(null);
  const [search, setSearch] = useState("");
  const [person, setPerson] = useState("");
  const [type, setType] = useState("");
  const [direction, setDirection] = useState<typeof directions[number]["value"]>();
  const [status, setStatus] = useState("");
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [invoiceTarget, setInvoiceTarget] = useState<{
    contact?: string;
    status?: InvoiceStatusFilter;
    direction?: InvoiceDirectionFilter;
    focusedEntryId?: string;
  } | null>(null);
  const reminderProps = { openReminder, formatDueLabel };

  if (!entries) return <p role="alert">Couldn’t read your payment entries. Reload to try again.</p>;

  const directory = contactIndex(clients);
  const rows: LedgerRow[] = [
    ...entries.map((entry) => ({
      ...entry, original: entry, remaining: balanceCents(entry),
      person: directory.forPayment(entry)?.name ?? entry.person,
    })),
    ...projects.filter((site) => site.priceValue > 0).map(projectRow),
  ];
  const people = Array.from(new Set(rows.map((row) => row.person).filter(Boolean))).sort();
  const suggestions = Array.from(new Set([...people, ...clients.map((client) => client.name)]));
  const contact = people.includes(person) ? person : "";
  const query = search.trim().toLowerCase();
  const matching = rows.filter((row) => {
    if ((status === "removed") !== (row.kind === "project" && row.removed)) return false;
    if (contact && row.person !== contact) return false;
    if (type && categoryOf(row.kind) !== type) return false;
    if (status === "open" && !row.remaining) return false;
    if (status === "settled" && row.remaining) return false;
    if (status === "reminders" && (!row.remaining || !row.dueAt)) return false;
    const loan = categoryOf(row.kind) === "lent" ? (isIncoming(row) ? "Money lent" : "Money borrowed") : "";
    return [row.person, row.text, row.notes, PAYMENT_TYPES[row.kind].label, loan, isIncoming(row) ? "To receive" : "To pay"]
      .some(value => value?.toLowerCase().includes(query));
  });
  const filtered = direction ? matching.filter(row => isIncoming(row) === (direction === "receive")) : matching;
  const rank = (row: LedgerRow) => !row.remaining ? Infinity : row.dueAt ? Date.parse(row.dueAt) : Number.MAX_SAFE_INTEGER;
  filtered.sort((a, b) => rank(a) - rank(b));

  function close() {
    setSelected(null);
    setEditing(false);
    setError("");
  }

  function switchEditor(open: boolean) {
    setEditing(open);
    const panel = closePayment.current?.closest(".modal");
    if (panel) panel.scrollTop = 0;
    closePayment.current?.focus({ preventScroll: true });
  }

  function save(previous: LedgerEntry, next: LedgerEntry | null) {
    try {
      const current = readEntries();
      const renewalId = next?.renewalId;
      if (!previous.id && renewalId && current.some(entry => entry.renewalId === renewalId)) {
        setEntries(current);
        setError("A payment already exists for this renewal. Close this form and open that payment.");
        return false;
      }
      const original = current.find((item) => item.id === previous.id);
      if (previous.id && JSON.stringify(original) !== JSON.stringify(previous)) {
        setEntries(current);
        setError("This entry changed on another device. Reopen it to see the latest balance.");
        return false;
      }
      if (next && (!previous.id || previous.person !== next.person || next.contactId == null)) {
        const linked = directory.named(next.person);
        next = { ...next, contactId: linked?.id, person: linked?.name ?? next.person };
      }
      if (next && balanceCents(next) === 0) next = { ...next, ...noReminder };
      if (!previous.id) {
        if (!next) return false;
        next = { ...next, id: `payment-${crypto.randomUUID()}` };
        current.unshift(next);
      } else {
        const index = current.indexOf(original!);
        if (next) current[index] = next;
        else current.splice(index, 1);
      }
      localStorage.setItem(PAYMENTS_KEY, JSON.stringify(current));
      setEntries(current);
      setError("");
      if (!previous.id) {
        setSearch("");
        setType("");
        if (next && direction && isIncoming(next) !== (direction === "receive")) setDirection(undefined);
        setStatus("");
        setPerson(contact === next?.person ? contact : "");
      }
      if (selected) {
        setSelected(next);
        if (editing && next) switchEditor(false);
        else setEditing(false);
      }
      return true;
    } catch {
      setError("Couldn’t save this payment. Check available storage and try again.");
      return false;
    }
  }

  function startEntry() {
    setError("");
    setSelected({
      kind: entryTypes.find(option => option.value === type)?.value ?? "client",
      direction,
      text: "", person: contact, currency: "EGP", cents: 0, notes: "", history: [], ...noReminder,
    });
    setEditing(true);
  }

  function changeReminder(row: LedgerRow, reminder: Reminder) {
    if (row.kind === "project") return setProjectReminder(row.projectId, reminder);
    save(row.original, { ...row.original, ...reminder });
  }

  function confirmRemoval() {
    if (!removing) return;
    if (removing.kind === "project") {
      setProjectRemoved(removing.projectId, true);
    } else {
      save(removing, null);
    }
    setRemoving(null);
    searchInput.current?.focus({ preventScroll: true });
  }

  const activeRowsCount = rows.filter(row => !(row.kind === "project" && row.removed)).length;

  function openInvoice(focusedEntryId?: string) {
    if (focusedEntryId) {
      setInvoiceTarget({ focusedEntryId });
      return;
    }
    const mappedStatus: InvoiceStatusFilter =
      status === "open" || status === "reminders" ? "unpaid" : status === "settled" ? "paid" : "all";
    setInvoiceTarget({
      contact,
      status: mappedStatus,
      direction: direction ?? "all",
    });
  }

  const balanceProps = { rows: matching, currency, usdEgpRate, showBreakdown: Boolean(contact) };
  const drawerTitle = editing ? selected?.id ? "Edit entry" : "Add entry" : selected?.text;
  return (
    <section className="ledger" aria-label="Payments">
      <WorkspaceHeading title="Payments" description={rateLabel}>
        <div className="ledger-actions">
          {currencyControls}
          <button type="button" className="icon-action" aria-label={moneyVisible ? "Hide amounts, names and websites" : "Show amounts, names and websites"}
            title={moneyVisible ? "Hide amounts, names and websites" : "Show amounts, names and websites"} aria-pressed={!moneyVisible} onClick={toggleMoney}>
            <WorkspaceIcon name={moneyVisible ? "eye" : "hidden"} />
          </button>
          <button type="button" className="secondary-action ledger-invoice-action" disabled={!activeRowsCount} onClick={() => openInvoice()}>
            <WorkspaceIcon name="invoice" /><span>Invoice</span>
          </button>
          <button type="button" className="primary-action" onClick={startEntry}><WorkspaceIcon name="plus" />Add entry</button>
        </div>
      </WorkspaceHeading>

      <div className="ledger-totals" role="group" aria-label="Balances for matching entries">
        {directions.map(option => (
          <BalanceCard key={option.value} {...balanceProps} direction={option} selected={direction === option.value}
            onToggle={() => setDirection(direction === option.value ? undefined : option.value)} />
        ))}
      </div>
      {renewalError && <p className="muted">License renewals are unavailable. Check your connection.</p>}
      {renewal && <ProductLicenses product={renewal.product} filter={renewal.suffix} close={() => setRenewal(undefined)} />}
      {renewals.length > 0 && <details className="ledger-renewals" open>
        <WorkspaceSummary icon="lock">License renewals · {renewals.length}</WorkspaceSummary>
        {renewals.map(license => {
          const renewalId = "renewal-" + license.id + "-" + license.expires;
          const existing = entries.find(entry => entry.renewalId === renewalId);
          const expired = license.expires < new Date().toISOString().slice(0, 10);
          return <article key={renewalId}>
            <div><strong><PrivateText value={license.customer} /> · {license.name}</strong>
              <small>•••• {license.suffix} · {expired ? "Expired" : "Expires"} {displayDate(license.expires)}</small>
            </div>
            <button className="secondary-action" onClick={() => {
              const product = readProducts()?.find(p => p.id === license.product);
              if (product) setRenewal({ product, suffix: license.suffix });
              else setRenewalError(true);
            }}>Manage key</button>
            <button className="secondary-action" onClick={() => {
              setError("");
              setSelected(existing ?? { renewalId, kind: "client", text: license.name + " renewal", person: license.customer,
                notes: "License ending " + license.suffix + " · " + displayDate(license.expires), cents: 0, currency, history: [], ...noReminder });
              setEditing(!existing);
            }}>{existing ? balanceCents(existing) ? "View payment" : "Paid" : "Add payment"}</button>
          </article>;
        })}
      </details>}
      <div className="ledger-list">
        <div className="ledger-filters">
          <input ref={searchInput} type="search" className="search-input" aria-label="Search payments" placeholder="Search payments" value={search} onChange={(event) => setSearch(event.target.value)} />
          <WorkspaceSelect sensitive label="Filter by contact" value={contact} onChange={setPerson} options={[
            { value: "", label: "All contacts" },
            ...people.map(name => ({ value: name, label: name })),
          ]} />
          <WorkspaceSelect label="Filter by type" value={type} onChange={setType} options={[
            { value: "", label: "All types" },
            ...entryTypes, { value: "project", label: PAYMENT_TYPES.project.label },
          ]} />
          <WorkspaceSelect label="Filter by status" value={status} onChange={setStatus} options={[
            { value: "", label: "All statuses" },
            { value: "open", label: "Open" },
            { value: "settled", label: "Settled" },
            { value: "reminders", label: "Reminders" },
            { value: "removed", label: "Removed projects" },
          ]} />
        </div>
        {!selected && error && <p role="alert" className="ledger-error">{error}</p>}
        {filtered.length ? (
          <>
            <div className="ledger-columns ledger-head" aria-hidden="true">
              <span>Entry</span><span>Type</span><span>Reminder</span><span>Balance</span><span />
            </div>
            {filtered.map((row) => {
              const incoming = isIncoming(row);
              const entry = row.kind === "project" ? row : row.original;
              const open = () => entry.kind === "project" ? openProject(entry.projectId) : setSelected(entry);
              const removeLabel = entry.kind === "project" ? "Remove " + entry.text + " from Payments" : "Delete " + entry.text;
              return (
                <article className={`ledger-columns ledger-row${incoming ? "" : " ledger-out"}`} key={row.id}>
                  <div className="ledger-entry">
                    <div className="ledger-title">
                      <button type="button" className="ledger-title-button" onClick={open}>
                        <strong><bdi>{row.text}</bdi></strong>
                        {moneyVisible && row.person && <span className="ledger-person-pill"><bdi>{row.person}</bdi></span>}
                      </button>
                      {!moneyVisible && row.person && <span className="ledger-person-pill"><PrivateText label="contact" value={row.person} /></span>}
                    </div>
                    <RowNotes row={row}/>
                  </div>
                  <span className="ledger-type">
                    <WorkspaceIcon name={incoming ? "incoming" : "outgoing"} />
                    {PAYMENT_TYPES[row.kind].label}
                  </span>
                  {row.kind === "project" && row.removed ? (
                    <span className="ledger-no-reminder">Removed</span>
                  ) : row.remaining ? (
                    <ReminderButton entry={row} onChange={(reminder) => changeReminder(row, reminder)} {...reminderProps} />
                  ) : <span className="ledger-no-reminder">—</span>}
                  <div className="ledger-balance">
                    <strong>{money(row.remaining || row.cents, row.currency)}</strong>
                    <small>{!row.remaining ? "Settled" : <>{row.remaining < row.cents && "Partial · "}{incoming ? "To receive" : "To pay"}</>}</small>
                  </div>
                  <div className="ledger-row-actions">
                    {entry.kind === "project" && entry.removed ? (
                      <button type="button" className="icon-action ledger-restore" title="Restore to Payments"
                        aria-label={"Restore " + entry.text + " to Payments"} onClick={() => {
                          setProjectRemoved(entry.projectId, false);
                          setStatus("");
                          searchInput.current?.focus({ preventScroll: true });
                        }}>
                        <WorkspaceIcon name="restore" />
                      </button>
                    ) : (
                      <button type="button" className="icon-action ledger-remove" title={removeLabel}
                        aria-label={removeLabel} onClick={() => setRemoving(entry)}>
                        <WorkspaceIcon name="trash" />
                      </button>
                    )}
                    <button className="icon-action ledger-open" type="button" aria-label={"Manage " + row.text} onClick={open}>
                      <WorkspaceIcon name="chevron" />
                    </button>
                  </div>
                </article>
              );
            })}
          </>
        ) : (
          <div className="empty-state">
            <WorkspaceIcon name="wallet" />
            <h2>{rows.length ? "No matching payments" : "No payments yet"}</h2>
            {rows.length ? (
              <button className="secondary-action" type="button" onClick={() => { setSearch(""); setPerson(""); setType(""); setDirection(undefined); setStatus(""); }}>Clear filters</button>
            ) : <p>Add an entry or set a price on a project.</p>}
          </div>
        )}
      </div>

      {removing && (
        <RemovalDialog
          title={removing.kind === "project" ? "Remove from Payments?" : "Delete entry?"}
          context={removing.kind === "project" ? "Project balance" : "Payment entry"}
          action={removing.kind === "project" ? "Remove from Payments" : "Delete entry"}
          onConfirm={confirmRemoval}
          onCancel={() => setRemoving(null)}
        >
          <p><strong className="delete-project-name" dir="auto">{removing.text}</strong>{removing.person && <> (<PrivateText label="contact" value={removing.person} />)</>}</p>
          {removing.kind === "project" ? (
            <p className="muted">
              The project and its payment history will stay in Projects.
              {removing.dueAt && " This will also clear its payment reminder."}
              {" "}You can restore the balance from the Removed projects filter.
            </p>
          ) : (
            <p className="muted">This permanently deletes the entry, its history and any reminder.</p>
          )}
        </RemovalDialog>
      )}
      {selected && createPortal(
        <WorkspaceDialog backdropClassName="workspace-drawer mint-drawer ledger-drawer" className="modal" aria-label={drawerTitle}>
            <div className="modal-header">
              <MintSky layer="feature" scene="payments" />
              <div><p className="card-kicker">Payments</p><h2><bdi>{drawerTitle}</bdi></h2></div>
              <button ref={closePayment} type="button" className="icon-action" aria-label="Close payment" onClick={close}><WorkspaceIcon name="close" /></button>
            </div>
            {error && <p role="alert" className="ledger-error">{error}</p>}
            {editing ? (
              <EntryForm entry={selected} people={suggestions} onSave={(next) => save(selected, next)}
                onCancel={() => switchEditor(false)} reminderProps={reminderProps} />
            ) : (
              <EntryDetails entry={selected} onEdit={() => switchEditor(true)}
                onSave={(next) => save(selected, next)} onDelete={() => save(selected, null)}
                onInvoice={() => openInvoice(selected.id)} reminderProps={reminderProps} />
            )}
            <MintSky layer="drawer" scene="payments" />
          </WorkspaceDialog>,
        document.querySelector(".app")!
      )}
      {invoiceTarget && (
        <PaymentInvoiceModal
          entries={entries}
          projects={projects}
          clients={clients}
          defaultCurrency={currency}
          usdEgpRate={usdEgpRate}
          initialContact={invoiceTarget.contact}
          initialStatus={invoiceTarget.status}
          initialDirection={invoiceTarget.direction}
          focusedEntryId={invoiceTarget.focusedEntryId}
          moneyVisible={moneyVisible}
          onClose={() => setInvoiceTarget(null)}
        />
      )}
    </section>
  );
}
