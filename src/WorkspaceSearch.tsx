import type { ProjectSummary, Task, Snippet, Client, LedgerEntry } from "../platform/shared/contracts";

import { notePlainText } from "../platform/shared/notes";

interface SearchData { projects: ProjectSummary[]; tasks: Task[]; snippets: Snippet[]; clients: Client[] }
type Destination =
  | { tab: string; item?: undefined }
  | { tab: "client"; item: Client }
  | { tab: "payments"; item: LedgerEntry }
  | { tab: "schedule"; item: ProjectSummary }
  | { tab: "todos"; item: Task }
  | { tab: "products"; item: Product }
  | { tab: "snippets"; item: Snippet };
export type SearchResult = Destination & { icon: string; title: string; detail: string };
import { PrivacyMode } from "./PrivateText";
import { useContext, useEffect, useId, useRef, useState } from "react";
import { SECTIONS, WorkspaceDialog, WorkspaceIcon } from "./WorkspaceNavigation";
import { loadEntries } from "./paymentEntries";
import { readProducts, searchText, type Product } from "./productModel";

function searchResults(query: string, { projects, tasks, snippets, clients, payments, products }: SearchData & { payments: LedgerEntry[]; products: Product[] }) {
  const matches: SearchResult[] = [];
  const term = query.trim().toLowerCase();
  const pages = [...SECTIONS, ["clients", "Contacts", "clients"], ["settings", "Settings", "settings"]];
  for (const [tab, title, icon] of pages) {
    if (title.toLowerCase().includes(term) || ((tab === "schedule" || tab === "clients") && tab.includes(term))) {
      matches.push({ tab, title, icon, detail: "Workspace" });
    }
  }
  if (!term) return matches;

  function include(destination: Destination, icon: string, title: string, detail: string, extra = "") {
    if (`${title} ${detail} ${extra}`.toLowerCase().includes(term)) {
      matches.push({ ...destination, icon, title, detail });
    }
  }

  for (const project of projects) {
    include({ tab: "schedule", item: project }, "schedule", project.name, project.clientName || "Project", project.url);
  }
  for (const payment of payments) {
    include({ tab: "payments", item: payment }, "wallet", payment.text, payment.person);
  }
  for (const product of products) {
    include({ tab: "products", item: product }, "package", product.name, product.kind + " · " + product.plan, searchText(product));
  }
  for (const task of tasks) {
    include({ tab: "todos", item: task }, "checklist", notePlainText(task.text), task.done ? "Completed" : task.category);
  }
  for (const client of clients) include({ tab: "client", item: client }, "clients", client.name, "Contact · " + (client.category ?? "Other"), [client.email, client.phone].join(" "));
  for (const snippet of snippets) include({ tab: "snippets", item: snippet }, "code", snippet.title, snippet.category, snippet.content);
  return matches;
}

export function SearchButton({ onOpen }: { onOpen(): void }) {
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k" || event.altKey) return;
      if (document.querySelector('[role="dialog"], dialog[open]')) return;
      event.preventDefault();
      onOpen();
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [onOpen]);

  return (
    <button type="button" className="find-button" aria-label="Search workspace" onClick={onOpen}>
      <WorkspaceIcon name="search" />
      <span>Search workspace</span>
      <kbd>{/Mac/.test(navigator.platform) ? "⌘ K" : "Ctrl K"}</kbd>
    </button>
  );
}

export default function WorkspaceSearch({ projects, tasks, snippets, clients, onChoose, onClose }: SearchData & { onChoose(result: SearchResult): void; onClose(): void }) {
  const hidden = useContext(PrivacyMode);
  const id = useId();
  const [query, setQuery] = useState("");
  const [payments] = useState(() => loadEntries() || []);
  const [products] = useState(() => readProducts() ?? []);
  const [index, setIndex] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const results = searchResults(query, { projects, tasks, snippets, clients, payments, products });
  const active = Math.min(index, results.length - 1);
  useEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active, query]);

  function navigate(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!results.length || event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      onChoose(results[active]);
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setIndex((active + step + results.length) % results.length);
    }
  }

  return (
    <WorkspaceDialog backdropClassName="find-backdrop" className="modal find-dialog" aria-label="Search workspace" onEscape={onClose}>
        <div className="find-box">
          <WorkspaceIcon name="search" />
          <input data-dialog-focus role="combobox" aria-expanded="true" aria-controls={id}
            aria-label="Search workspace" autoComplete="off" placeholder="Find projects, contacts, tasks…"
            aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
            onKeyDown={navigate} value={query} onChange={(event) => { setQuery(event.target.value); setIndex(0); }} />
          <button type="button" className="icon-action" onClick={onClose} aria-label="Close search"><WorkspaceIcon name="close" /></button>
        </div>
        <div ref={list} role="listbox" id={id} aria-label="Results" className="find-results">
          {results.map((result, position) => (
            <div key={`${result.tab}-${result.item?.id ?? "page"}`} role="option" id={`${id}-${position}`}
              aria-selected={position === active} onClick={() => onChoose(result)}>
              <WorkspaceIcon name={result.icon} />
              <span>
                <strong dir="auto">{hidden && result.tab === "client" ? "Hidden contact" : result.title}</strong>
                <small>{hidden && result.item && (result.tab === "schedule" || result.tab === "payments") ? "Name hidden" : result.detail}</small>
              </span>
              <WorkspaceIcon name="chevron" />
            </div>
          ))}
        </div>
        {!results.length && <p className="muted" role="status">No matches. Try a different name or keyword.</p>}
      </WorkspaceDialog>
  );
}
