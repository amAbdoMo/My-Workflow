import { useEffect, useRef } from "react";

import {
  ArrowDownLeft, ArrowLeft, ArrowRight, ArrowUpRight, Bell, CalendarCheck2,
  Check, ChevronDown, ChevronRight, CircleAlert, Clock3, CodeXml, Copy, Download, Ellipsis,
  Eye, EyeOff, Inbox, Layers, ListChecks, Mail, Menu, Moon, NotebookText, Pencil, Plus,
  Search, Send, Settings2, SquareCode, Sun, Trash2, TriangleAlert, Users, Wallet, X,
} from "lucide-react";

export const SECTIONS = [
  ["schedule", "Projects", "schedule"],
  ["payments", "Payments", "wallet"],
  ["snippets", "Snippets", "code"],
  ["email", "Email Migration", "mail"],
  ["todos", "To-Do", "checklist"],
];

const ICONS = {
  schedule: CalendarCheck2, wallet: Wallet, code: SquareCode, mail: Mail, checklist: ListChecks,
  clients: Users, settings: Settings2, plus: Plus, close: X, arrow: ArrowRight, back: ArrowLeft,
  chevron: ChevronRight, edit: Pencil, trash: Trash2, download: Download, warning: TriangleAlert,
  moon: Moon, bell: Bell, more: Ellipsis, eye: Eye, hidden: EyeOff, incoming: ArrowDownLeft,
  outgoing: ArrowUpRight, search: Search, clock: Clock3, overdue: CircleAlert, projects: Layers,
  notes: NotebookText, copy: Copy, check: Check, inbox: Inbox, send: Send, down: ChevronDown,
  sun: Sun, terminal: CodeXml, menu: Menu,
};

export function WorkspaceIcon({ name }) {
  const Icon = ICONS[name];
  return <Icon className="workspace-icon" size={18} strokeWidth={1.8} aria-hidden="true" />;
}

export function WorkspaceNavigation({ activeTab, onSelect }) {
  return (
    <nav className="app-tabs workspace-nav" aria-label="Main sections">
      <span className="workspace-nav-label">Workspace</span>
      {SECTIONS.map(([tab, label, icon]) => (
        <button key={tab} type="button" className={`tab-button${activeTab === tab ? " tab-button-active" : ""}`} aria-current={activeTab === tab ? "page" : undefined} onClick={() => onSelect(tab)}>
          <WorkspaceIcon name={icon} /><span>{tab === "email" ? <>Email<span className="nav-migration"> Migration</span></> : label}</span>
        </button>
      ))}
    </nav>
  );
}

export function WorkspaceHeading({ title, description, children }) {
  return (
    <header className="workspace-heading">
      <div><h2>{title}</h2><p className="muted">{description}</p></div>
      {children}
    </header>
  );
}

export function WorkspaceBreadcrumb({ activeTab }) {
  const label = SECTIONS.find(([tab]) => tab === activeTab)?.[1] ?? "Settings";
  return (
    <div className="workspace-breadcrumb">
      <span>Workspace</span><WorkspaceIcon name="chevron" /><strong>{label}</strong>
    </div>
  );
}

export function WorkspaceActions({ label, className = "", children }) {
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
        event.currentTarget.firstElementChild.focus();
      }}
    >
      <summary aria-label={label} title={label}><WorkspaceIcon name="more" /></summary>
      <div className="workspace-actions-list" onClick={(event) => {
        if (!event.target.closest("button")) return;
        const disclosure = event.currentTarget.parentElement;
        disclosure.firstElementChild.focus();
        disclosure.open = false;
      }}>
        {children}
      </div>
    </details>
  );
}

function visibleTabStops(panel) {
  return Array.from(panel.querySelectorAll('button, input, select, textarea, summary, a[href], [tabindex="0"]'))
    .filter((element) => !element.disabled && element.getClientRects().length > 0);
}

function keepDialogFocus(event, onDismiss) {
  if (event.key === "Escape" && !event.defaultPrevented) {
    event.preventDefault();
    event.stopPropagation();
    onDismiss();
  }
  if (event.key !== "Tab") return;
  const stops = visibleTabStops(event.currentTarget);
  const leaving = event.shiftKey ? stops[0] : stops.at(-1);
  if (document.activeElement !== leaving) return;
  event.preventDefault();
  (event.shiftKey ? stops.at(-1) : stops[0])?.focus();
}

export function WorkspaceDialog({ onDismiss, children, ...props }) {
  const panel = useRef(null);
  useEffect(() => {
    const opener = document.activeElement;
    panel.current.querySelector("[data-dialog-focus], .modal-header button")?.focus({ preventScroll: true });
    return () => { if (opener?.isConnected) opener.focus({ preventScroll: true }); };
  }, []);
  return (
    <section {...props} ref={panel} role="dialog" aria-modal="true" onKeyDown={(event) => keepDialogFocus(event, onDismiss)}>
      {children}
    </section>
  );
}
