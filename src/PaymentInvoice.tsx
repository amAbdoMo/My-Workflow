import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Calendar, Check, Eye, FileText, ImageDown, ImagePlus, Printer, RotateCcw, SlidersHorizontal } from "lucide-react";
import type { Client, LedgerEntry, Note, ProjectSummary } from "../platform/shared/contracts";
import { noteMarker } from "../platform/shared/notes";
import { contactIndex } from "./contactModel";
import { MintSky } from "./MintStarfield";
import { WorkspaceDialog, WorkspaceIcon, WorkspaceSummary } from "./WorkspaceNavigation";
import WorkspaceSelect from "./WorkspaceSelect";
import InvoiceColorPicker from "./InvoiceColorPicker";
import { renderInvoicePngBlob, triggerBlobDownload } from "./invoicePng";
import {
  DEFAULT_INVOICE_LOGO,
  INVOICE_TEMPLATES,
  accentThemeVars,
  buildInvoiceData,
  buildPdfFilename,
  buildSourceRows,
  bumpInvoiceSequence,
  filterInvoiceRows,
  formatDisplayDate,
  formatExchangeRate,
  formatInvoiceMoney,
  formatInvoiceNumber,
  inferDefaultCurrency,
  localIsoDate,
  parseShortDateToIso,
  readInvoiceProfile,
  rowStatus,
  saveInvoiceProfile,
  type InvoiceComputed,
  type InvoiceDirectionFilter,
  type InvoiceItemStatus,
  type InvoiceProfile,
  type InvoiceStatusFilter,
  type InvoiceTemplate,
} from "./invoiceModel";
import "./PaymentInvoice.css";

export interface PaymentInvoiceModalProps {
  entries: LedgerEntry[];
  projects: ProjectSummary[];
  clients: Client[];
  defaultCurrency: string;
  usdEgpRate: number;
  initialContact?: string;
  initialStatus?: InvoiceStatusFilter;
  initialDirection?: InvoiceDirectionFilter;
  focusedEntryId?: string;
  moneyVisible: boolean;
  onClose(): void;
}

interface DocumentViewProps {
  computed: InvoiceComputed;
  title: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  recipientName: string;
  recipientEmail: string;
  recipientPhone: string;
  senderName: string;
  senderDetails: string;
  footerNote: string;
  accentColor: string;
  logoSrc: string;
  showLogo: boolean;
  template: InvoiceTemplate;
  usdEgpRate: number;
  showNotes: boolean;
  showHistory: boolean;
  showBadges: boolean;
  showSummaryCards: boolean;
}

const STATUS_LABELS: Record<InvoiceItemStatus, string> = {
  paid: "Paid",
  partial: "Partial",
  unpaid: "Unpaid",
};

const OVERALL_BADGE: Record<InvoiceItemStatus, string> = {
  paid: "Paid in full",
  partial: "Partially paid",
  unpaid: "Payment due",
};

function renderBoldParts(text: string) {
  const parts = text.split("**");
  return parts.map((part, index) => {
    if (index % 2 === 0) return part;
    return index === parts.length - 1 ? `**${part}` : <strong key={index}>{part}</strong>;
  });
}

function readLogoFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const raw = typeof reader.result === "string" ? reader.result : "";
      if (!raw.startsWith("data:image/")) {
        reject(new Error("Select a valid image file."));
        return;
      }
      if (file.type === "image/svg+xml" || raw.length <= 32_000) {
        resolve(raw);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(raw);
      img.onload = () => {
        const maxSide = 256;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(raw);
        ctx.drawImage(img, 0, 0, width, height);
        try {
          resolve(canvas.toDataURL("image/png"));
        } catch {
          resolve(raw);
        }
      };
      img.src = raw;
    };
    reader.readAsDataURL(file);
  });
}

function ShortDateInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange(iso: string): void;
}) {
  const formatted = value ? formatDisplayDate(value) : "";
  const [draft, setDraft] = useState<string | null>(null);
  const pickerRef = useRef<HTMLInputElement>(null);

  function openPicker() {
    const picker = pickerRef.current;
    if (!picker) return;
    if (typeof picker.showPicker === "function") {
      try {
        picker.showPicker();
        return;
      } catch {
        // Fallback to focus/click below.
      }
    }
    picker.focus();
    picker.click();
  }

  return (
    <label className="inv-date-label">
      <span>{label}</span>
      <div className="inv-date-control">
        <input
          type="text"
          inputMode="numeric"
          placeholder="dd/mm/yy"
          value={draft ?? formatted}
          onChange={event => {
            const raw = event.target.value;
            setDraft(raw);
            if (!raw.trim()) {
              onChange("");
              return;
            }
            const parsed = parseShortDateToIso(raw);
            if (parsed) onChange(parsed);
          }}
          onBlur={() => {
            if (draft === null) return;
            const parsed = parseShortDateToIso(draft);
            if (parsed !== null) onChange(parsed);
            setDraft(null);
          }}
        />
        <input
          ref={pickerRef}
          type="date"
          className="inv-date-native"
          tabIndex={-1}
          aria-hidden="true"
          value={value}
          onChange={event => {
            setDraft(null);
            onChange(event.target.value);
          }}
        />
        <button
          type="button"
          className="inv-date-calendar-btn"
          aria-label={`Choose ${label.toLowerCase()}`}
          onClick={openPicker}
        >
          <Calendar size={14} aria-hidden="true" />
        </button>
      </div>
    </label>
  );
}

function InvoiceFormattedNotes({ text, projectNotes }: { text?: string; projectNotes?: Note[] }) {
  if (projectNotes && projectNotes.length > 0) {
    return (
      <div className="inv-notes">
        {projectNotes.map(note => (
          <div key={note.id} className="inv-note-line" data-done={note.done || undefined}>
            <span className="inv-note-check" aria-hidden="true">
              {note.done && <Check size={10} strokeWidth={3} />}
            </span>
            <span><bdi>{renderBoldParts(note.text.replace(/\r?\n+/g, " · "))}</bdi></span>
          </div>
        ))}
      </div>
    );
  }
  const clean = (text || "").trim();
  if (!clean) return null;
  const lines = clean.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (!lines.length) return null;
  return (
    <div className="inv-notes">
      {lines.map((line, index) => {
        const prefix = line.match(noteMarker)?.[0] ?? "";
        const isTask = prefix.includes("[");
        const isDone = isTask && /x/i.test(prefix);
        const isHeading = prefix.startsWith("#");
        const body = line.slice(prefix.length);
        return (
          <div key={index} className="inv-note-line" data-done={isDone || undefined} data-heading={isHeading || undefined}>
            {isTask ? (
              <span className="inv-note-check" aria-hidden="true">
                {isDone && <Check size={10} strokeWidth={3} />}
              </span>
            ) : !isHeading && prefix ? (
              <span className="inv-note-marker">{prefix.length === 2 ? "•" : prefix.trim()}</span>
            ) : null}
            <span><bdi>{renderBoldParts(body)}</bdi></span>
          </div>
        );
      })}
    </div>
  );
}

export function InvoiceDocument({
  computed,
  title,
  invoiceNumber,
  issueDate,
  dueDate,
  recipientName,
  recipientEmail,
  recipientPhone,
  senderName,
  senderDetails,
  footerNote,
  accentColor,
  logoSrc,
  showLogo,
  template,
  usdEgpRate,
  showNotes,
  showHistory,
  showBadges,
  showSummaryCards,
}: DocumentViewProps) {
  const { items, payments, totals, currency, hasConversion, hasIncoming, hasOutgoing } = computed;
  const paidLabel = hasOutgoing && !hasIncoming ? "Paid" : "Received";
  const remainingLabel = totals.remainingCents <= 0 ? "Settled" : hasOutgoing && !hasIncoming ? "Remaining to pay" : "Balance due";
  const showPersonColumn = !recipientName.trim() && new Set(items.map(item => item.person).filter(Boolean)).size > 1;
  const displayTitle = title.trim() || computed.suggestedTitle;
  const senderLines = senderDetails
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);
  const themeStyle = accentThemeVars(accentColor) as React.CSSProperties;

  return (
    <article className="invoice-sheet" data-template={template} data-accent-color={accentColor} style={themeStyle}>
      <header className="inv-header">
        <div className="inv-brand">
          {showLogo && (
            <div className="inv-brand-logo-wrap">
              <img className="inv-brand-logo" src={logoSrc || DEFAULT_INVOICE_LOGO} alt="" />
            </div>
          )}
          <div className="inv-brand-copy">
            <h1><bdi>{senderName.trim() || "WorkflowY"}</bdi></h1>
            {senderLines.length > 0 && (
              <div className="inv-sender-meta">
                {senderLines.map((line, idx) => (
                  <span key={idx}><bdi>{line}</bdi></span>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="inv-doc-head">
          <span className="inv-doc-type"><bdi>{displayTitle}</bdi></span>
          {invoiceNumber.trim() && <strong className="inv-doc-number">#{invoiceNumber.trim()}</strong>}
          {showBadges && items.length > 0 && (
            <span className={`inv-status-pill inv-status-${totals.overallStatus}`}>
              {OVERALL_BADGE[totals.overallStatus]}
            </span>
          )}
        </div>
      </header>

      <section className="inv-meta-grid">
        <div className="inv-bill-to">
          <span className="inv-kicker">{hasOutgoing && !hasIncoming ? "Payable to" : "Bill to"}</span>
          <strong className="inv-client-name">
            <bdi>{recipientName.trim() || (showPersonColumn ? "Multiple contacts" : items[0]?.person || "Client")}</bdi>
          </strong>
          {recipientEmail.trim() && <span className="inv-client-detail"><bdi>{recipientEmail.trim()}</bdi></span>}
          {recipientPhone.trim() && <span className="inv-client-detail"><bdi>{recipientPhone.trim()}</bdi></span>}
        </div>
        <dl className="inv-dates">
          {issueDate && (
            <div>
              <dt>Issue date</dt>
              <dd>{formatDisplayDate(issueDate)}</dd>
            </div>
          )}
          {dueDate && (
            <div>
              <dt>Due date</dt>
              <dd>{formatDisplayDate(dueDate)}</dd>
            </div>
          )}
          <div>
            <dt>Currency</dt>
            <dd>{currency}{hasConversion ? ` · 1 USD = ${formatExchangeRate(usdEgpRate)}` : ""}</dd>
          </div>
          <div>
            <dt>Items</dt>
            <dd>{totals.itemCount}</dd>
          </div>
        </dl>
      </section>

      {showSummaryCards && (
        <section className="inv-kpi-strip" aria-label="Invoice totals summary">
          <div className="inv-kpi">
            <span>Total</span>
            <strong>{formatInvoiceMoney(totals.totalCents, currency)}</strong>
          </div>
          <div className="inv-kpi inv-kpi-paid">
            <span>{paidLabel}</span>
            <strong>{formatInvoiceMoney(totals.paidCents, currency)}</strong>
          </div>
          {totals.discountCents > 0 && (
            <div className="inv-kpi">
              <span>Discounts</span>
              <strong>−{formatInvoiceMoney(totals.discountCents, currency)}</strong>
            </div>
          )}
          <div className={`inv-kpi ${totals.remainingCents > 0 ? "inv-kpi-due" : "inv-kpi-settled"}`}>
            <span>{remainingLabel}</span>
            <strong>{formatInvoiceMoney(totals.remainingCents, currency)}</strong>
          </div>
        </section>
      )}

      <section className="inv-section">
        <div className="inv-table-wrap">
          <table className="inv-table">
            <thead>
              <tr>
                <th className="inv-col-num">#</th>
                <th>Description</th>
                {showBadges && <th className="inv-col-status">Status</th>}
                <th className="inv-col-money">Total</th>
                <th className="inv-col-money">{paidLabel}</th>
                <th className="inv-col-money">Remaining</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, index) => {
                const subParts = [
                  showPersonColumn && item.person ? item.person : "",
                  item.title.trim().toLowerCase() !== item.kindLabel.trim().toLowerCase() ? item.kindLabel : "",
                  item.dueDate && item.status !== "paid" ? `Due ${formatDisplayDate(item.dueDate)}` : "",
                ].filter(Boolean);
                return (
                  <tr key={item.id} className="inv-item-row">
                    <td className="inv-col-num">{index + 1}</td>
                    <td className="inv-col-desc">
                      <div className="inv-item-title">
                        <strong><bdi>{item.title}</bdi></strong>
                        {subParts.length > 0 && (
                          <span className="inv-item-sub">
                            {subParts.map((part, i) => (
                              <span key={i}>{i > 0 ? " · " : ""}<bdi>{part}</bdi></span>
                            ))}
                          </span>
                        )}
                      </div>
                      {showNotes && <InvoiceFormattedNotes text={item.notes} projectNotes={item.projectNotes} />}
                    </td>
                    {showBadges && (
                      <td className="inv-col-status">
                        <span className={`inv-badge inv-badge-${item.status}`}>{STATUS_LABELS[item.status]}</span>
                      </td>
                    )}
                    <td className="inv-col-money">
                      <span>{formatInvoiceMoney(item.totalCents, currency)}</span>
                      {item.converted && (
                        <small className="inv-orig-amt">
                          {formatInvoiceMoney(item.originalTotalCents, item.originalCurrency)}
                        </small>
                      )}
                    </td>
                    <td className="inv-col-money inv-money-paid">
                      {formatInvoiceMoney(item.paidCents, currency)}
                      {item.discountCents > 0 && (
                        <small className="inv-orig-amt">
                          Disc. {formatInvoiceMoney(item.discountCents, currency)}
                        </small>
                      )}
                    </td>
                    <td className={`inv-col-money ${item.remainingCents > 0 ? "inv-money-due" : "inv-money-settled"}`}>
                      {formatInvoiceMoney(item.remainingCents, currency)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {showHistory && payments.length > 0 && (
        <section className="inv-section inv-history-section">
          <h3 className="inv-section-heading">Payment history</h3>
          <div className="inv-table-wrap">
            <table className="inv-table inv-history-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Entry</th>
                  <th>Type</th>
                  <th className="inv-col-money">Amount</th>
                </tr>
              </thead>
              <tbody>
                {payments.map(record => (
                  <tr key={record.id} className="inv-history-row">
                    <td className="inv-history-date">{record.date ? formatDisplayDate(record.date) : "—"}</td>
                    <td>
                      <span className="inv-history-entry"><bdi>{record.itemTitle}</bdi></span>
                      {record.note && <small className="inv-history-note"><bdi>{record.note}</bdi></small>}
                    </td>
                    <td>
                      <span className={`inv-history-tag inv-history-${record.kind}`}>
                        {record.kind === "discount" ? "Discount" : record.kind === "marked-paid" ? "Settled" : record.incoming ? "Received" : "Paid"}
                      </span>
                    </td>
                    <td className="inv-col-money">
                      <span>{formatInvoiceMoney(record.amountCents, currency)}</span>
                      {record.converted && (
                        <small className="inv-orig-amt">
                          {formatInvoiceMoney(record.originalAmountCents, record.originalCurrency)}
                        </small>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="inv-summary-block">
        <div className="inv-summary-spacer">
          {footerNote.trim() && (
            <div className="inv-terms">
              <span className="inv-kicker">Notes &amp; Payment instructions</span>
              <p dir="auto">{footerNote.trim()}</p>
            </div>
          )}
        </div>
        <dl className="inv-totals-box">
          <div>
            <dt>Subtotal</dt>
            <dd>{formatInvoiceMoney(totals.totalCents, currency)}</dd>
          </div>
          {totals.discountCents > 0 && (
            <div>
              <dt>Discounts</dt>
              <dd>−{formatInvoiceMoney(totals.discountCents, currency)}</dd>
            </div>
          )}
          <div>
            <dt>{paidLabel}</dt>
            <dd className="inv-money-paid">−{formatInvoiceMoney(totals.paidCents, currency)}</dd>
          </div>
          <div className="inv-totals-grand">
            <dt>{remainingLabel}</dt>
            <dd>{formatInvoiceMoney(totals.remainingCents, currency)}</dd>
          </div>
        </dl>
      </section>

      <footer className="inv-footer">
        <span><bdi>{senderName.trim() || "WorkflowY"}</bdi></span>
        <span>
          {invoiceNumber.trim() ? `#${invoiceNumber.trim()} · ` : ""}
          {issueDate ? formatDisplayDate(issueDate) : ""}
        </span>
      </footer>
    </article>
  );
}

export default function PaymentInvoiceModal({
  entries,
  projects,
  clients,
  defaultCurrency,
  usdEgpRate,
  initialContact = "",
  initialStatus = "all",
  initialDirection = "all",
  focusedEntryId,
  moneyVisible,
  onClose,
}: PaymentInvoiceModalProps) {
  const allRows = useMemo(() => buildSourceRows(entries, projects, clients), [entries, projects, clients]);
  const directory = useMemo(() => contactIndex(clients), [clients]);
  const people = useMemo(
    () => Array.from(new Set(allRows.map(row => row.person).filter(Boolean))).sort(),
    [allRows]
  );

  const focusedRow = focusedEntryId ? allRows.find(row => row.id === focusedEntryId) : undefined;
  const startingContact = focusedRow?.person || (people.includes(initialContact) ? initialContact : "");
  const startingDirection: InvoiceDirectionFilter = focusedRow
    ? (focusedRow.incoming ? "receive" : "pay")
    : initialDirection;

  const [profile, setProfile] = useState<InvoiceProfile>(() => readInvoiceProfile());
  const [contact, setContact] = useState(startingContact);
  const [statusFilter, setStatusFilter] = useState<InvoiceStatusFilter>(focusedRow ? "all" : initialStatus);
  const [directionFilter, setDirectionFilter] = useState<InvoiceDirectionFilter>(startingDirection);
  const [mobilePane, setMobilePane] = useState<"customize" | "preview">("customize");
  const [logoError, setLogoError] = useState("");
  const [exportingPng, setExportingPng] = useState(false);
  const [exportError, setExportError] = useState("");
  const logoInputRef = useRef<HTMLInputElement>(null);

  const scopeRows = useMemo(
    () => filterInvoiceRows(allRows, { contact, status: statusFilter, direction: directionFilter }),
    [allRows, contact, statusFilter, directionFilter]
  );

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    focusedRow ? [focusedRow.id] : scopeRows.map(row => row.id)
  );
  const [selectionCustomized, setSelectionCustomized] = useState(Boolean(focusedRow));

  const activeIds = useMemo(() => {
    if (!selectionCustomized) return scopeRows.map(row => row.id);
    const valid = new Set(scopeRows.map(row => row.id));
    return selectedIds.filter(id => valid.has(id));
  }, [scopeRows, selectedIds, selectionCustomized]);

  const includedRows = useMemo(() => {
    const picked = new Set(activeIds);
    return scopeRows.filter(row => picked.has(row.id));
  }, [scopeRows, activeIds]);

  const [currencyOverride, setCurrencyOverride] = useState<string | null>(null);
  const invoiceCurrency = currencyOverride ?? inferDefaultCurrency(includedRows.length ? includedRows : scopeRows, defaultCurrency);

  const computed = useMemo(
    () => buildInvoiceData(includedRows, invoiceCurrency, usdEgpRate),
    [includedRows, invoiceCurrency, usdEgpRate]
  );

  const [invoiceNumber, setInvoiceNumber] = useState(() => formatInvoiceNumber(profile));
  const [customTitle, setCustomTitle] = useState<string | null>(null);
  const [issueDate, setIssueDate] = useState(() => localIsoDate());
  const [customDueDate, setCustomDueDate] = useState<string | null>(null);

  const matchedContact = contact ? directory.named(contact) : undefined;
  const [recipientDraft, setRecipientDraft] = useState(() => ({
    forContact: startingContact,
    name: startingContact,
    email: matchedContact?.email || "",
    phone: matchedContact?.phone || "",
  }));

  const recipient = recipientDraft.forContact === contact
    ? recipientDraft
    : {
        forContact: contact,
        name: contact,
        email: matchedContact?.email || "",
        phone: matchedContact?.phone || "",
      };

  const [showNotes, setShowNotes] = useState(true);
  const [showHistory, setShowHistory] = useState(true);
  const [showBadges, setShowBadges] = useState(true);
  const [showSummaryCards, setShowSummaryCards] = useState(true);
  const exportedNumberRef = useRef<string | null>(null);

  const effectiveTitle = customTitle ?? computed.suggestedTitle;
  const effectiveDueDate = customDueDate ?? computed.suggestedDueDate;
  const activeLogoSrc = profile.logoDataUrl || DEFAULT_INVOICE_LOGO;

  useEffect(() => {
    document.body.dataset.invoiceOpen = "true";
    return () => {
      delete document.body.dataset.invoiceOpen;
      delete document.body.dataset.printingInvoice;
    };
  }, []);

  function updateProfile(fields: Partial<InvoiceProfile>) {
    setProfile(current => {
      const next = { ...current, ...fields };
      saveInvoiceProfile(next);
      return next;
    });
  }

  function updateRecipient(fields: Partial<{ name: string; email: string; phone: string }>) {
    setRecipientDraft({ ...recipient, ...fields, forContact: contact });
  }

  function changeContact(nextContact: string) {
    setContact(nextContact);
    setSelectionCustomized(false);
    setCurrencyOverride(null);
    setCustomDueDate(null);
  }

  function changeStatus(nextStatus: InvoiceStatusFilter) {
    setStatusFilter(nextStatus);
    setSelectionCustomized(false);
  }

  function changeDirection(nextDirection: InvoiceDirectionFilter) {
    setDirectionFilter(nextDirection);
    setSelectionCustomized(false);
  }

  function toggleItem(id: string) {
    setSelectionCustomized(true);
    setSelectedIds(current => {
      const base = selectionCustomized ? current : scopeRows.map(row => row.id);
      return base.includes(id) ? base.filter(item => item !== id) : [...base, id];
    });
  }

  function selectAll() {
    setSelectionCustomized(false);
    setSelectedIds(scopeRows.map(row => row.id));
  }

  function clearSelection() {
    setSelectionCustomized(true);
    setSelectedIds([]);
  }

  async function handleLogoUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setLogoError("Choose a PNG, JPG, WebP, or SVG image.");
      return;
    }
    try {
      const dataUrl = await readLogoFileAsDataUrl(file);
      setLogoError("");
      updateProfile({ logoDataUrl: dataUrl, showLogo: true });
    } catch {
      setLogoError("Couldn't load that image. Try a smaller PNG or JPG.");
    }
  }

  function markInvoiceExported() {
    if (exportedNumberRef.current !== invoiceNumber) {
      exportedNumberRef.current = invoiceNumber;
      setProfile(current => bumpInvoiceSequence(current, invoiceNumber));
    }
  }

  function handleExportPdf() {
    if (!computed.items.length) return;
    setExportError("");
    const previousTitle = document.title;
    const filename = buildPdfFilename(invoiceNumber, recipient.name || contact, effectiveTitle);
    document.title = filename;
    document.body.dataset.printingInvoice = "true";
    markInvoiceExported();

    let restored = false;
    const restore = () => {
      if (restored) return;
      restored = true;
      document.title = previousTitle;
      delete document.body.dataset.printingInvoice;
      window.removeEventListener("afterprint", restore);
    };
    window.addEventListener("afterprint", restore, { once: true });
    window.print();
    window.setTimeout(restore, 1200);
  }

  async function handleExportPng() {
    if (!computed.items.length || exportingPng) return;
    setExportingPng(true);
    setExportError("");
    try {
      const filename = buildPdfFilename(invoiceNumber, recipient.name || contact, effectiveTitle);
      const blob = await renderInvoicePngBlob(documentProps);
      triggerBlobDownload(blob, `${filename}.png`);
      markInvoiceExported();
    } catch {
      setExportError("Couldn't save PNG image. Try Save PDF instead.");
    } finally {
      setExportingPng(false);
    }
  }

  const scopeAllDirections = useMemo(
    () => filterInvoiceRows(allRows, { contact, status: "all", direction: "all" }),
    [allRows, contact]
  );
  const hasBothDirections = scopeAllDirections.some(row => row.incoming) && scopeAllDirections.some(row => !row.incoming);

  const documentProps: DocumentViewProps = {
    computed,
    title: effectiveTitle,
    invoiceNumber,
    issueDate,
    dueDate: effectiveDueDate,
    recipientName: recipient.name,
    recipientEmail: recipient.email,
    recipientPhone: recipient.phone,
    senderName: profile.senderName,
    senderDetails: profile.senderDetails,
    footerNote: profile.footerNote,
    accentColor: profile.accentColor,
    logoSrc: activeLogoSrc,
    showLogo: profile.showLogo,
    template: profile.template,
    usdEgpRate,
    showNotes,
    showHistory,
    showBadges,
    showSummaryCards,
  };

  const appRoot = document.querySelector(".app") ?? document.body;

  return (
    <>
      {createPortal(
        <WorkspaceDialog
          backdropClassName="invoice-backdrop"
          className="modal invoice-studio"
          aria-label="Payment invoice"
          onEscape={onClose}
        >
          <div className="modal-header invoice-studio-header">
            <MintSky layer="feature" scene="payments" />
            <div className="invoice-studio-heading">
              <p className="card-kicker">Payments · Invoice Export</p>
              <h2><bdi>{recipient.name || "Payment invoice"}</bdi></h2>
            </div>
            <div className="invoice-studio-top-actions">
              <button
                type="button"
                className="secondary-action invoice-export-btn"
                disabled={!computed.items.length || exportingPng}
                onClick={() => void handleExportPng()}
              >
                <ImageDown size={16} aria-hidden="true" />
                <span>{exportingPng ? "Saving…" : "Save PNG"}</span>
              </button>
              <button
                type="button"
                className="primary-action invoice-export-btn"
                disabled={!computed.items.length}
                onClick={handleExportPdf}
              >
                <Printer size={16} aria-hidden="true" />
                <span>Save PDF</span>
              </button>
              <button
                type="button"
                className="icon-action"
                aria-label="Close invoice"
                onClick={onClose}
              >
                <WorkspaceIcon name="close" />
              </button>
            </div>
          </div>

          <div className="invoice-mobile-tabs" role="tablist" aria-label="Invoice view">
            <button
              type="button"
              role="tab"
              aria-selected={mobilePane === "customize"}
              className={mobilePane === "customize" ? "invoice-tab-active" : ""}
              onClick={() => setMobilePane("customize")}
            >
              <SlidersHorizontal size={15} aria-hidden="true" />
              Customize
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobilePane === "preview"}
              className={mobilePane === "preview" ? "invoice-tab-active" : ""}
              onClick={() => setMobilePane("preview")}
            >
              <Eye size={15} aria-hidden="true" />
              Preview ({computed.items.length})
            </button>
          </div>

          <div className="invoice-studio-body" data-mobile-pane={mobilePane}>
            <aside className="invoice-controls" aria-label="Invoice customization">
              <section className="invoice-control-group">
                <h3>Payments to include</h3>
                <label>
                  Contact
                  <WorkspaceSelect
                    label="Invoice contact"
                    value={contact}
                    onChange={changeContact}
                    options={[
                      { value: "", label: "All contacts" },
                      ...people.map(name => ({ value: name, label: name })),
                    ]}
                  />
                </label>

                <div className="invoice-segmented-block">
                  <span className="invoice-field-label">Payment status</span>
                  <div className="invoice-segmented" role="group" aria-label="Filter invoice by status">
                    {([
                      ["all", "All"],
                      ["unpaid", "Unpaid"],
                      ["paid", "Paid"],
                    ] as const).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={statusFilter === value}
                        onClick={() => changeStatus(value)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {hasBothDirections && (
                  <div className="invoice-segmented-block">
                    <span className="invoice-field-label">Direction</span>
                    <div className="invoice-segmented" role="group" aria-label="Filter invoice by direction">
                      {([
                        ["all", "Both"],
                        ["receive", "To receive"],
                        ["pay", "To pay"],
                      ] as const).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={directionFilter === value}
                          onClick={() => changeDirection(value)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="invoice-picker">
                  <div className="invoice-picker-head">
                    <span>Items ({activeIds.length}/{scopeRows.length})</span>
                    <div className="invoice-picker-links">
                      <button type="button" onClick={selectAll} disabled={activeIds.length === scopeRows.length}>All</button>
                      <button type="button" onClick={clearSelection} disabled={activeIds.length === 0}>None</button>
                    </div>
                  </div>
                  {scopeRows.length > 0 ? (
                    <div className="invoice-picker-list">
                      {scopeRows.map(row => {
                        const checked = activeIds.includes(row.id);
                        const status = rowStatus(row);
                        return (
                          <label key={row.id} className="invoice-picker-item">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleItem(row.id)}
                            />
                            <span className="invoice-picker-copy">
                              <strong><bdi>{row.text}</bdi></strong>
                              <small>
                                {!contact && row.person ? <><bdi>{row.person}</bdi> · </> : null}
                                {STATUS_LABELS[status]}
                              </small>
                            </span>
                            <span className="invoice-picker-amt">
                              {formatInvoiceMoney(row.remaining || row.cents, row.currency)}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="invoice-picker-empty">No payments match these filters.</p>
                  )}
                </div>
              </section>

              <section className="invoice-control-group">
                <h3>Invoice details</h3>
                <div className="invoice-field-grid">
                  <label>
                    Document title
                    <input
                      dir="auto"
                      value={effectiveTitle}
                      placeholder={computed.suggestedTitle}
                      onChange={event => setCustomTitle(event.target.value)}
                    />
                  </label>
                  <label>
                    Invoice #
                    <input
                      value={invoiceNumber}
                      placeholder="INV-2026-001"
                      onChange={event => setInvoiceNumber(event.target.value)}
                    />
                  </label>
                  <ShortDateInput label="Issue date" value={issueDate} onChange={setIssueDate} />
                  <ShortDateInput label="Due date" value={effectiveDueDate} onChange={setCustomDueDate} />
                </div>

                <div className="invoice-segmented-block">
                  <span className="invoice-field-label">
                    Currency {computed.hasConversion ? `(1 USD = ${formatExchangeRate(usdEgpRate)})` : ""}
                  </span>
                  <div className="invoice-segmented" role="group" aria-label="Invoice currency">
                    {(["USD", "EGP"] as const).map(code => (
                      <button
                        key={code}
                        type="button"
                        aria-pressed={invoiceCurrency === code}
                        onClick={() => setCurrencyOverride(code)}
                      >
                        {code === "USD" ? "USD ($)" : "EGP (E£)"}
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              <details className="invoice-control-group invoice-collapsible" open>
                <WorkspaceSummary icon="clients">Client &amp; Sender</WorkspaceSummary>
                <div className="invoice-collapsible-body">
                  <label>
                    Bill to name
                    <input
                      dir="auto"
                      placeholder="Client or contact name"
                      value={recipient.name}
                      onChange={event => updateRecipient({ name: event.target.value })}
                    />
                  </label>
                  <div className="invoice-field-grid">
                    <label>
                      Client email
                      <input
                        type="email"
                        placeholder="client@example.com"
                        value={recipient.email}
                        onChange={event => updateRecipient({ email: event.target.value })}
                      />
                    </label>
                    <label>
                      Client phone
                      <input
                        placeholder="+20..."
                        value={recipient.phone}
                        onChange={event => updateRecipient({ phone: event.target.value })}
                      />
                    </label>
                  </div>
                  <div className="invoice-divider" />
                  <div className="invoice-logo-field">
                    <div className="invoice-label-row">
                      <span className="invoice-field-label-inline">Brand logo</span>
                      <span className="invoice-saved-tag">Saved</span>
                    </div>
                    <div className="invoice-logo-row">
                      <div className="invoice-logo-thumb" data-hidden={!profile.showLogo || undefined}>
                        <img src={activeLogoSrc} alt="Invoice logo preview" />
                      </div>
                      <div className="invoice-logo-actions">
                        <input
                          ref={logoInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          className="invoice-logo-input"
                          aria-label="Upload invoice logo"
                          onChange={handleLogoUpload}
                        />
                        <button
                          type="button"
                          className="secondary-action invoice-logo-btn"
                          onClick={() => logoInputRef.current?.click()}
                        >
                          <ImagePlus size={14} aria-hidden="true" />
                          <span>{profile.logoDataUrl ? "Change" : "Upload"}</span>
                        </button>
                        {profile.logoDataUrl && (
                          <button
                            type="button"
                            className="secondary-action invoice-logo-btn"
                            title="Reset to WorkflowY logo"
                            aria-label="Reset logo to default"
                            onClick={() => {
                              setLogoError("");
                              updateProfile({ logoDataUrl: "", showLogo: true });
                            }}
                          >
                            <RotateCcw size={14} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                    {logoError && <p className="invoice-logo-error" role="alert">{logoError}</p>}
                  </div>
                  <label>
                    <span className="invoice-label-row">
                      <span>From / Business name</span>
                      <span className="invoice-saved-tag">Saved</span>
                    </span>
                    <input
                      dir="auto"
                      placeholder="Your name or studio"
                      value={profile.senderName}
                      onChange={event => updateProfile({ senderName: event.target.value })}
                    />
                  </label>
                  <label>
                    Sender contact details
                    <textarea
                      rows={2}
                      dir="auto"
                      placeholder="Email, phone, website, or address"
                      value={profile.senderDetails}
                      onChange={event => updateProfile({ senderDetails: event.target.value })}
                    />
                  </label>
                  <label>
                    Payment instructions / footer note
                    <textarea
                      rows={2}
                      dir="auto"
                      placeholder="Instapay, bank transfer details, or thank-you message"
                      value={profile.footerNote}
                      onChange={event => updateProfile({ footerNote: event.target.value })}
                    />
                  </label>
                </div>
              </details>

              <details className="invoice-control-group invoice-collapsible">
                <WorkspaceSummary icon="settings">Style &amp; Sections</WorkspaceSummary>
                <div className="invoice-collapsible-body">
                  <div className="invoice-segmented-block">
                    <span className="invoice-field-label">Accent color</span>
                    <InvoiceColorPicker
                      value={profile.accentColor}
                      onChange={accentColor => updateProfile({ accentColor })}
                    />
                  </div>

                  <div className="invoice-segmented-block">
                    <span className="invoice-field-label">Template</span>
                    <div className="invoice-segmented" role="group" aria-label="Invoice layout template">
                      {INVOICE_TEMPLATES.map(option => (
                        <button
                          key={option.value}
                          type="button"
                          title={option.hint}
                          aria-pressed={profile.template === option.value}
                          onClick={() => updateProfile({ template: option.value })}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="invoice-toggles" role="group" aria-label="Invoice sections">
                    {([
                      ["Brand logo", profile.showLogo, () => updateProfile({ showLogo: !profile.showLogo })],
                      ["Summary cards", showSummaryCards, () => setShowSummaryCards(v => !v)],
                      ["Item notes", showNotes, () => setShowNotes(v => !v)],
                      ["Payment history", showHistory, () => setShowHistory(v => !v)],
                      ["Status badges", showBadges, () => setShowBadges(v => !v)],
                    ] as const).map(([label, checked, toggle]) => (
                      <button
                        key={label}
                        type="button"
                        role="switch"
                        aria-checked={checked}
                        className="invoice-switch-row"
                        onClick={toggle}
                      >
                        <span className="invoice-switch-label">{label}</span>
                        <span className="invoice-switch-track" aria-hidden="true">
                          <span className="invoice-switch-thumb" />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </details>
            </aside>

            <section className="invoice-preview-stage" aria-label="Invoice preview">
              {exportError && (
                <div className="invoice-export-error" role="alert">
                  {exportError}
                </div>
              )}
              {!moneyVisible && (
                <div className="invoice-privacy-note">
                  Privacy mode is on — invoice preview and exports show full names and amounts.
                </div>
              )}
              {computed.items.length > 0 ? (
                <div className="invoice-paper-frame">
                  <InvoiceDocument {...documentProps} />
                </div>
              ) : (
                <div className="invoice-empty-preview">
                  <FileText size={32} aria-hidden="true" />
                  <h3>No items selected</h3>
                  <p>Select at least one payment on the left to build and export your PDF invoice.</p>
                </div>
              )}
            </section>
          </div>

          <div className="invoice-mobile-bar">
            <div className="invoice-mobile-total">
              <small>{computed.totals.remainingCents > 0 ? "Balance due" : "Total"}</small>
              <strong>
                {formatInvoiceMoney(
                  computed.totals.remainingCents > 0 ? computed.totals.remainingCents : computed.totals.totalCents,
                  computed.currency
                )}
              </strong>
            </div>
            <div className="invoice-mobile-export-group">
              <button
                type="button"
                className="secondary-action"
                disabled={!computed.items.length || exportingPng}
                onClick={() => void handleExportPng()}
              >
                <ImageDown size={15} aria-hidden="true" />
                {exportingPng ? "…" : "PNG"}
              </button>
              <button
                type="button"
                className="primary-action"
                disabled={!computed.items.length}
                onClick={handleExportPdf}
              >
                <Printer size={15} aria-hidden="true" />
                PDF
              </button>
            </div>
          </div>
        </WorkspaceDialog>,
        appRoot
      )}
      {computed.items.length > 0 && createPortal(
        <div className="invoice-print-host" aria-hidden="true">
          <InvoiceDocument {...documentProps} />
        </div>,
        document.body
      )}
    </>
  );
}
