import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { BriefcaseBusiness, Building2, Contact, Globe, Handshake, Heart, Mail, Phone, Users } from "lucide-react";
import type { Client, ContactCategory, Id, LedgerEntry, ProjectSummary } from "../platform/shared/contracts";
import { balanceCents, formatMoney, isIncoming, normalizePayments } from "../platform/shared/paymentModel";
import { contactKey, directory, deletionBlock, draftChanged, type ContactDraft, type ContactRecord } from "./contactModel";
import { usePaymentEntries } from "./paymentEntries";
import { MintSky } from "./MintStarfield";
import { NoteEditor, NoteText } from "./PaymentNotes";
import { PrivacyMode, PrivateAmount, PrivateText } from "./PrivateText";
import { formatShortDate } from "./dateFormat";
import RemovalDialog from "./RemovalDialog";
import { WorkspaceDialog, WorkspaceIcon } from "./WorkspaceNavigation";
import WorkspaceSelect from "./WorkspaceSelect";
import "./Contacts.css";

const icons = { Family: Heart, Friends: Users, Clients: BriefcaseBusiness, Coworkers: Handshake,
  Companies: Building2, Services: Globe, Other: Contact };
const categories = Object.keys(icons).map(value => ({ value, label: value }));

interface Props {
  contacts: Client[];
  projects: ProjectSummary[];
  currency: string;
  rate: number;
  draftClientId: Id;
  selected?: Id;
  select(id?: Id): void;
  draft?: ContactDraft;
  change(draft?: ContactDraft): void;
  save(): string;
  remove(contact: Client): string;
  close(): void;
  openProject(id: Id): void;
  openPayment(entry: LedgerEntry): void;
}

function Badge({ category = "Other" }: { category?: ContactCategory }) {
  const Icon = icons[category] ?? Contact;
  return <span className="contact-badge" data-category={category}><Icon size={19} aria-hidden /></span>;
}

function Balances({ record, currency, compact }: { record: ContactRecord; currency: string; compact?: boolean }) {
  return <div className={compact ? "contact-amounts compact" : "contact-amounts"}>
    {(["receive", "pay"] as const).map(direction => {
      if (compact && !record[direction]) return null;
      return <div key={direction} className={"contact-" + direction}>
        <span><WorkspaceIcon name={direction === "pay" ? "outgoing" : "incoming"}/>To {direction}</span>
        <strong><PrivateAmount value={formatMoney(record[direction] / 100, currency)}/></strong>
      </div>;
    })}
  </div>;
}

function RecordLink({ label, status, balance, open }: {
  label: string; status: string; balance?: string; open(): void;
}) {
  return <div className="contact-link">
    <button type="button" onClick={open}><bdi>{label}</bdi><small>{status}</small></button>
    {balance && <PrivateAmount value={balance}/>}
    <WorkspaceIcon name="chevron"/>
  </div>;
}

function Activity({ record, openProject, openPayment }: Pick<Props, "openProject" | "openPayment"> & { record: ContactRecord }) {
  const { projects, entries } = record;
  const history = [
    ...projects.flatMap(project => normalizePayments(project.payments).map(item => ({
      date: item.date, title: project.name, kind: "Received", amount: formatMoney(item.amount, item.currency),
    }))),
    ...entries.flatMap(entry => entry.history.map(item => ({
      date: formatShortDate(item.date ?? ""), title: entry.text,
      kind: item.kind === "discount" ? "Discount" : isIncoming(entry) ? "Received" : "Paid",
      amount: formatMoney(item.cents / 100, entry.currency),
    }))),
  ];
  const key = (date: string) => date.split("/").reverse().join("");
  history.sort((a, b) => key(b.date).localeCompare(key(a.date)));
  return <>
    {projects.length > 0 && <h3>Projects</h3>}
    {projects.map(project => <RecordLink key={project.id} label={project.name}
      status={project.removedFromPayments ? "Removed from Payments" : project.effectivePaid ? "Paid" : project.deadline}
      balance={project.remainingValue ? formatMoney(project.remainingValue, project.currency) : undefined}
      open={() => openProject(project.id)}/>)}
    {entries.length > 0 && <h3>Payment entries</h3>}
    {entries.map(entry => {
      const balance = balanceCents(entry);
      return <RecordLink key={entry.id} label={entry.text}
        status={!balance ? "Settled" : isIncoming(entry) ? "To receive" : "To pay"}
        balance={balance ? formatMoney(balance / 100, entry.currency) : undefined}
        open={() => openPayment(entry)}/>;
    })}
    <h3>Payment history</h3>
    {history.length ? history.map((item, index) => <div className="contact-transaction" key={index}>
      <div><bdi>{item.title}</bdi><small>{[item.kind, item.date].filter(Boolean).join(" · ")}</small></div>
      <PrivateAmount value={item.amount}/>
    </div>) : <p className="muted">No payments or discounts recorded yet.</p>}
  </>;
}

export default function Contacts({ contacts, projects, rate, currency, selected, select, draft, change, remove, save,
  draftClientId, close, openProject, openPayment }: Props) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [entries] = usePaymentEntries();
  const [confirm, setConfirm] = useState<"delete" | "discard" | "back">();
  const [error, setError] = useState("");
  const hidden = useContext(PrivacyMode);
  const body = useRef<HTMLDivElement>(null);
  const records = useMemo(() => directory(contacts, projects, entries ?? [], currency, rate),
    [contacts, projects, entries, currency, rate]);
  const record = records.find(r => r.contact.id === selected);
  const contact = record?.contact;
  const block = contact && deletionBlock(contact, projects, entries, draftClientId);
  const editing = !!draft;
  useEffect(() => {
    if (!body.current) return;
    body.current.scrollTop = 0;
    if (editing) body.current.querySelector("input")?.focus();
    else if (selected != null) body.current.focus({ preventScroll: true });
  }, [selected, editing]);

  const term = contactKey(query);
  const matches = records.filter(({ contact: c }) =>
    (!filter || filter === (c.category ?? "Other")) &&
    (!term || contactKey([c.name, c.email, c.phone].join(" ")).includes(term)));
  const update = (fields: Partial<Client>) => {
    if (draft) change({ ...draft, value: { ...draft.value, ...fields } });
    setError("");
  };
  const goBack = () => {
    setError("");
    if (draft) change(undefined);
    else select(undefined);
  };
  const title = draft ? (draft.original ? "Edit contact" : "Add contact") : contact ? "Contact details" : "Contacts";
  const list = !contact && !draft;
  return <WorkspaceDialog backdropClassName="workspace-drawer mint-drawer" className="modal contacts-panel" aria-label="Contacts">
    <div className="modal-header">
      <MintSky layer="feature" scene="clients" />
      {!list && <button className="icon-action" type="button" aria-label="Back" onClick={() => draft && draftChanged(draft) ? setConfirm("back") : goBack()}><WorkspaceIcon name="back"/></button>}
      <div><h2>{title}</h2>{list && <p className="muted">Manage people and organizations across your workspace.</p>}</div>
      <button className="icon-action" type="button" aria-label="Close contacts"
        onClick={() => draft && draftChanged(draft) ? setConfirm("discard") : close()}><WorkspaceIcon name="close"/></button>
    </div>
    {list && <>
      <div className="contact-tools">
        <input type="search" aria-label="Search contacts" value={query} placeholder="Search contacts" onChange={e => setQuery(e.target.value)}/>
        <WorkspaceSelect label="Filter by category" value={filter} options={[{ value: "", label: "All categories" }, ...categories]} onChange={setFilter}/>
      </div>
      <div className="contact-list-head">
        <span role="status">{matches.length} {matches.length === 1 ? "contact" : "contacts"}</span>
        <button type="button" className="primary-action" onClick={() => change({ value: {
          id: crypto.randomUUID(), name: "", category: (filter || "Other") as ContactCategory,
        } })}><WorkspaceIcon name="plus"/>Add contact</button>
      </div>
    </>}
    <div ref={body} className="contact-body" tabIndex={-1}>
      {!entries && <p role="alert">Couldn’t load payments. Reload to see balances.</p>}
      {draft ? <form className="contact-form" onSubmit={event => {
        event.preventDefault();
        const message = save();
        setError(message);
        if (!message) { setQuery(""); setFilter(""); }
      }}>
        <label>Contact name<input required className="private-input" placeholder="Contact name" autoComplete="off" dir="auto"
          value={draft.value.name} onChange={e => update({ name: e.target.value })}/></label>
        <label>Category<span className="contact-category"><Badge category={draft.value.category}/>
          <WorkspaceSelect label="Category" value={draft.value.category ?? "Other"} options={categories}
            onChange={category => update({ category: category as ContactCategory })}/></span></label>
        <label>Phone (optional)<input className="private-input" type="tel" placeholder="Phone number"
          value={draft.value.phone ?? ""} onChange={e => update({ phone: e.target.value })}/></label>
        <label>Email (optional)<input className="private-input" type="email" placeholder="name@example.com"
          value={draft.value.email ?? ""} onChange={e => update({ email: e.target.value })}/></label>
        <NoteEditor value={draft.value.notes ?? ""} onChange={notes => update({ notes })}/>
        {error && <p role="alert">{error}</p>}
        <div className="contact-actions">
          <button type="button" className="secondary-action" onClick={goBack}>Cancel</button>
          <button type="submit" className="primary-action">{draft.original ? "Save changes" : "Save contact"}</button>
        </div>
      </form> : record && contact ? <div className="contact-details">
        <div className="contact-profile">
          <Badge category={contact.category}/>
          <div><strong><PrivateText value={contact.name} label="contact name"/></strong><small>{contact.category ?? "Other"}</small></div>
          <button type="button" className="secondary-action" aria-label="Edit contact" onClick={() => { setError(""); change({ original: contact, value: contact }); }}>
            <WorkspaceIcon name="edit"/>Edit</button>
        </div>
        {contact.phone && <div className="contact-channel"><Phone size={15}/><PrivateText value={contact.phone} label="phone"/></div>}
        {contact.email && <div className="contact-channel"><Mail size={15}/><PrivateText value={contact.email} label="email"/></div>}
        {entries && <Balances record={record} currency={currency}/>}
        {contact.notes && <><h3>Notes</h3>{hidden ? <PrivateText value={contact.notes} label="notes"/> : <NoteText text={contact.notes}/>}</>}
        <Activity record={record} openProject={openProject} openPayment={openPayment}/>
        <div className="contact-delete">
          {block && <p className="muted">{block}</p>}
          {error && <p role="alert">{error}</p>}
          <button type="button" className="danger-action" disabled={!!block} onClick={() => setConfirm("delete")}>
            <WorkspaceIcon name="trash"/>Delete contact</button>
        </div>
      </div> : <>
        {!matches.length && <p className="muted">{contacts.length ? "No matching contacts. Try another name or category." : "Add your first contact to get started."}</p>}
        {matches.map(item => <div className="contact-list-item" key={item.contact.id}>
          <Badge category={item.contact.category}/>
          <div className="contact-label">
            {hidden && <strong><PrivateText value={item.contact.name} label="contact name"/></strong>}
            <button className="contact-open" type="button" aria-label={hidden ? "View contact" : item.contact.name} onClick={() => select(item.contact.id)}>
              {!hidden && <bdi>{item.contact.name}</bdi>}
              <small>{item.contact.category ?? "Other"}</small>
              <WorkspaceIcon name="chevron"/>
            </button>
          </div>
          {entries && <Balances compact record={item} currency={currency}/>}
        </div>)}
      </>}
    </div>
    {confirm === "delete" && contact && <RemovalDialog title="Delete contact?" context="Contact" action="Delete contact"
      onCancel={() => setConfirm(undefined)} onConfirm={() => { setConfirm(undefined); setError(remove(contact)); }}>
      This permanently removes <PrivateText value={contact.name} label="contact name"/> and their contact details.
    </RemovalDialog>}
    {(confirm === "discard" || confirm === "back") && <RemovalDialog title="Discard changes?" context="Contact" action="Discard changes"
      onCancel={() => setConfirm(undefined)} onConfirm={() => { setConfirm(undefined); if (confirm === "back") goBack(); else close(); }}>Your unsaved contact changes will be lost.</RemovalDialog>}
    <MintSky layer="drawer" scene="clients"/>
  </WorkspaceDialog>;
}
