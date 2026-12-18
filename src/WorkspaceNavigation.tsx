import { useEffect, useRef } from "react";

import {
  ArrowDownLeft, ArrowLeft, ArrowRight, ArrowUpRight, Bell, CalendarCheck2,
  Check, ChevronDown, ChevronRight, ChevronUp, CircleAlert, Clock3, CodeXml, Copy, Download, Ellipsis,
  Eye, EyeOff, FileText, Inbox, Layers, ListChecks, Mail, Menu, Moon, NotebookText, Package, Pencil, Plus,
  CircleHelp, History, LockKeyhole, Pause, Play, Server, ShieldCheck, Upload, Search, Send, Settings2, SquareCode, Sun, Undo2, Trash2, TriangleAlert, Users, Wallet, X,
} from "lucide-react";

export const SECTIONS = [
  ["schedule", "Projects", "schedule"],
  ["payments", "Payments", "wallet"],
  ["snippets", "Snippets", "code"],
  ["email", "Email Migration", "mail"],
  ["todos", "To-Do", "checklist"],
  ["products", "Products", "package"],
];

const inMobileMenu = ([tab]: string[]) => tab === "email" || tab === "snippets";
export const MOBILE_MENU_SECTIONS = SECTIONS.filter(inMobileMenu);
const BOTTOM_SECTIONS = SECTIONS.filter(section => !inMobileMenu(section));

const ICONS = {
  schedule: CalendarCheck2, wallet: Wallet, code: SquareCode, mail: Mail, checklist: ListChecks,
  clients: Users, settings: Settings2, plus: Plus, close: X, arrow: ArrowRight, back: ArrowLeft,
  chevron: ChevronRight, edit: Pencil, trash: Trash2, download: Download, warning: TriangleAlert,
  moon: Moon, bell: Bell, more: Ellipsis, eye: Eye, hidden: EyeOff, incoming: ArrowDownLeft,
  outgoing: ArrowUpRight, search: Search, clock: Clock3, overdue: CircleAlert, projects: Layers,
  notes: NotebookText, copy: Copy, check: Check, inbox: Inbox, send: Send, down: ChevronDown, up: ChevronUp,
  help: CircleHelp, history: History, lock: LockKeyhole, pause: Pause, play: Play, server: Server, shield: ShieldCheck, upload: Upload,
  restore: Undo2, sun: Sun, terminal: CodeXml, menu: Menu, package: Package, invoice: FileText,
};

export function WorkspaceIcon({ name }: { name: string }) {
  const Icon = ICONS[name as keyof typeof ICONS];
  return <Icon className="workspace-icon" size={18} strokeWidth={1.8} aria-hidden="true" />;
}

export function WorkspaceSummary({ icon, children }: { icon?: keyof typeof ICONS; children: React.ReactNode }) {
  return <summary className="workspace-summary">
    {icon && <WorkspaceIcon name={icon}/>}
    {children}
    <ChevronDown className="summary-chevron" size={16} aria-hidden="true"/>
  </summary>;
}

export function WorkspaceNavigation({ activeTab, mobile, onSelect }: { activeTab: string; mobile: boolean; onSelect(tab: string): void }) {
  return (
    <nav className="app-tabs workspace-nav" aria-label="Main sections">
      <span className="workspace-nav-label">Workspace</span>
      {(mobile ? BOTTOM_SECTIONS : SECTIONS).map(([tab, label, icon]) => (
        <button key={tab} type="button" className={`tab-button${activeTab === tab ? " tab-button-active" : ""}`} aria-current={activeTab === tab ? "page" : undefined} onClick={() => onSelect(tab)}>
          <WorkspaceIcon name={icon} /><span>{label}</span>
        </button>
      ))}
    </nav>
  );
}

export function WorkspaceHeading({ title, description, children }: { title: string; description: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="workspace-heading">
      <div><h2>{title}</h2><p className="muted">{description}</p></div>
      {children}
    </header>
  );
}

export function WorkspaceBreadcrumb({ activeTab }: { activeTab: string }) {
  const label = SECTIONS.find(([tab]) => tab === activeTab)?.[1] ?? "Settings";
  return (
    <div className="workspace-breadcrumb">
      <span>Workspace</span><WorkspaceIcon name="chevron" /><strong>{label}</strong>
    </div>
  );
}

export function WorkspaceActions({ label, className = "", showText, children }: { label: string; className?: string; showText?: boolean; children: React.ReactNode }) {
  return (
    <details
      className={`workspace-actions ${className}`}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !event.currentTarget.open) return;
        event.stopPropagation();
        event.currentTarget.open = false;
        event.currentTarget.querySelector("summary")?.focus();
      }}
    >
      <summary aria-label={label} title={label}><WorkspaceIcon name="more" />{showText && "More"}</summary>
      <div className="workspace-actions-list" onClick={(event) => {
        if (!(event.target instanceof Element) || !event.target.closest("button")) return;
        const disclosure = event.currentTarget.closest("details");
        if (!disclosure) return;
        disclosure.querySelector("summary")?.focus();
        disclosure.open = false;
      }}>
        {children}
      </div>
    </details>
  );
}

function visibleTabStops(panel: HTMLElement) {
  return Array.from(panel.querySelectorAll<HTMLElement>('button, input, select, textarea, summary, a[href], [tabindex="0"]'))
    .filter((element) => !element.matches(":disabled") && element.getClientRects().length > 0);
}

function keepDialogFocus(event: React.KeyboardEvent<HTMLElement>, onEscape?: () => void) {
  if (event.key === "Escape" && !event.defaultPrevented && !event.nativeEvent.isComposing) {
    event.preventDefault();
    event.stopPropagation();
    if (onEscape) onEscape();
    else event.currentTarget.querySelector<HTMLElement>(".modal-header button")?.focus();
  }
  if (event.key !== "Tab") return;
  const stops = visibleTabStops(event.currentTarget);
  const leaving = event.shiftKey ? stops[0] : stops.at(-1);
  if (document.activeElement !== leaving) return;
  event.preventDefault();
  (event.shiftKey ? stops.at(-1) : stops[0])?.focus();
}

export function WorkspaceDialog({ backdropClassName = "", onEscape, children, ...props }: React.HTMLAttributes<HTMLElement> & {
  backdropClassName?: string;
  onEscape?(): void;
}) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    panel.current?.querySelector<HTMLElement>("[data-dialog-focus], .modal-header button")?.focus({ preventScroll: true });
    return () => { if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true }); };
  }, []);
  return (
    <div className={`modal-backdrop ${backdropClassName}`} onMouseDown={event => {
      if (event.target === event.currentTarget) event.preventDefault();
    }}>
      <section {...props} ref={panel} role="dialog" aria-modal="true" onKeyDown={event => keepDialogFocus(event, onEscape)}>
        {children}
      </section>
    </div>
  );
}
