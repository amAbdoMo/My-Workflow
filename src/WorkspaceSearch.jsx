import { useEffect, useId, useRef, useState } from "react";
import { SECTIONS, WorkspaceDialog, WorkspaceIcon } from "./WorkspaceNavigation";
import { loadEntries } from "./paymentEntries";

function searchResults(query, { projects, tasks, snippets, clients, payments }) {
  const matches = [];
  const term = query.trim().toLowerCase();
  const pages = [...SECTIONS, ["clients", "Clients", "clients"], ["settings", "Settings", "settings"]];
  for (const [tab, title, icon] of pages) {
    if (title.toLowerCase().includes(term) || (tab === "schedule" && tab.includes(term))) {
      matches.push({ tab, title, icon, detail: "Workspace" });
    }
  }
  if (!term) return matches;

  function include(tab, icon, item, title, detail, extra = "") {
    if (`${title} ${detail} ${extra}`.toLowerCase().includes(term)) {
      matches.push({ tab, icon, title, detail, item });
    }
  }

  for (const project of projects) {
    include("schedule", "schedule", project, project.name, project.clientName || "Project", project.url);
  }
  for (const payment of payments) {
    include("payments", "wallet", payment, payment.text, payment.person);
  }
  for (const task of tasks) {
    include("todos", "checklist", task, task.text, task.done ? "Completed" : task.category);
  }
  for (const client of clients) include("client", "clients", client, client.name, "Client projects");
  for (const snippet of snippets) include("snippets", "code", snippet, snippet.title, snippet.category, snippet.content);
  return matches;
}

export function SearchButton({ onOpen }) {
  useEffect(() => {
    const shortcut = (event) => {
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

export default function WorkspaceSearch({ projects, tasks, snippets, clients, onChoose, onClose }) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [payments] = useState(() => loadEntries() || []);
  const [index, setIndex] = useState(0);
  const list = useRef(null);
  const results = searchResults(query, { projects, tasks, snippets, clients, payments });
  const active = Math.min(index, results.length - 1);
  useEffect(() => {
    list.current.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active, query]);

  function navigate(event) {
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
    <div className="modal-backdrop find-backdrop" onClick={onClose}>
      <WorkspaceDialog className="modal find-dialog" aria-label="Search workspace" onDismiss={onClose} onClick={(event) => event.stopPropagation()}>
        <div className="find-box">
          <WorkspaceIcon name="search" />
          <input data-dialog-focus role="combobox" aria-expanded="true" aria-controls={id}
            aria-label="Search workspace" autoComplete="off" placeholder="Find projects, tasks, snippets…"
            aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
            onKeyDown={navigate} value={query} onChange={(event) => { setQuery(event.target.value); setIndex(0); }} />
          <button type="button" className="icon-action" onClick={onClose} aria-label="Close search"><WorkspaceIcon name="close" /></button>
        </div>
        <div ref={list} role="listbox" id={id} aria-label="Results" className="find-results">
          {results.map((result, position) => (
            <div key={`${result.tab}-${result.item?.id ?? "page"}`} role="option" id={`${id}-${position}`}
              aria-selected={position === active} onClick={() => onChoose(result)}>
              <WorkspaceIcon name={result.icon} />
              <span><strong dir="auto">{result.title}</strong><small>{result.detail}</small></span>
              <WorkspaceIcon name="chevron" />
            </div>
          ))}
        </div>
        {!results.length && <p className="muted" role="status">No matches. Try a different name or keyword.</p>}
      </WorkspaceDialog>
    </div>
  );
}
