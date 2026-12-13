import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, Bold, Check, CircleAlert, Eye, Heading2, List, ListChecks, ListOrdered, Pencil, Sparkles } from "lucide-react";
import { MintSky } from "./MintStarfield";
import { WorkspaceDialog, WorkspaceIcon } from "./WorkspaceNavigation";
import { noteMarker as marker } from "../platform/shared/notes";
import "./PaymentNotes.css";

// Only interpret our formatting shortcuts. User text, including HTML, stays text.
export function NoteText({ text, onChange, disabled }: { text: string; onChange?(value: string): void; disabled?: boolean }) {
  const lines = text.split(/\r?\n/);
  return <div className="note-copy">
    {lines.map((line, i) => {
      const prefix = line.match(marker)?.[0] ?? "";
      const task = prefix.includes("[");
      const done = task && /x/i.test(prefix);
      const heading = prefix.startsWith("#");
      const content = line.slice(prefix.length).split("**");
      const tick = <span className="note-check">{done && <Check/>}</span>;
      return <div key={i} dir="auto" className="note-line" data-done={done} data-heading={heading}>
        {task && (onChange ?
          <button type="button" disabled={disabled} aria-label={"Check item " + (i + 1)} aria-pressed={done} onClick={() => {
            lines[i] = line.replace(/\[[ xX]\]/, done ? "[ ]" : "[x]");
            onChange(lines.join("\n"));
          }}>{tick}</button> : tick)}
        {!heading && !task && prefix && <span className="note-marker">{prefix.length === 2 ? "•" : prefix}</span>}
        <div>{content.map((part, j) => {
          if (j % 2 === 0) return part;
          return j === content.length - 1 ? "**" + part : <strong key={j}>{part}</strong>;
        })}</div>
      </div>;
    })}
  </div>;
}

const tools = [
  ["Bold", Bold, "**"], ["Heading", Heading2, "## "], ["Bulleted list", List, "- "],
  ["Numbered list", ListOrdered, "1. "], ["Checklist", ListChecks, "- [ ] "],
  ["Move line up", ArrowUp, "up"], ["Move line down", ArrowDown, "down"],
] as const;

export function NoteEditor({ value, onChange, label = "Notes (optional)", task, compactPlaceholder }: {
  value: string; onChange(value: string): void; label?: string; compactPlaceholder?: string; task?: "create" | "edit";
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const [preview, setPreview] = useState(false);
  const [active, setActive] = useState(false);
  const surface = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!active) return;
    const editor = surface.current!;
    // A press on the next control blurs the field before mouseup, including on touch.
    // Keep the layout stable until the browser has picked the release target.
    let pressed = false;
    const press = () => { pressed = true; };
    const release = () => {
      pressed = false;
      if (!editor.contains(document.activeElement)) setActive(false);
    };
    const leave = (event: FocusEvent) => {
      if (!pressed && !editor.contains(event.relatedTarget as Node | null)) setActive(false);
    };
    document.addEventListener("mousedown", press, true);
    document.addEventListener("mouseup", release, true);
    editor.addEventListener("focusout", leave);
    return () => {
      document.removeEventListener("mousedown", press, true);
      document.removeEventListener("mouseup", release, true);
      editor.removeEventListener("focusout", leave);
    };
  }, [active]);

  useEffect(() => {
    if (!compactPlaceholder || !active || typeof ResizeObserver === "undefined") return;
    // Expanding the toolbar or typing another line can push the field under Save.
    const editor = surface.current!;
    const resize = new ResizeObserver(() => {
      if (editor.matches(":focus-within")) editor.scrollIntoView({ block: "nearest", behavior: "instant" });
    });
    resize.observe(editor);
    return () => resize.disconnect();
  }, [active, compactPlaceholder]);

  function format(action: string) {
    const el = input.current!;
    const from = el.selectionStart, to = el.selectionEnd;
    const start = value.slice(0, from).lastIndexOf("\n") + 1;
    const end = value.indexOf("\n", to > from ? to - 1 : to);
    el.focus();
    if (action === "**") {
      const selected = value.slice(from, to);
      if (selected.startsWith("**") && selected.endsWith("**") && selected.length >= 4) {
        el.setRangeText(selected.slice(2, -2), from, to, "select");
      } else {
        el.setRangeText("**" + selected + "**", from, to);
        el.setSelectionRange(from + 2, to + 2);
      }
    } else if (action === "up" || action === "down") {
      const lines = value.split("\n");
      const index = value.slice(0, from).split("\n").length - 1;
      const count = value.slice(start, end < 0 ? value.length : end).split("\n").length;
      const other = action === "up" ? index - 1 : index + count;
      if (other < 0 || other >= lines.length) return;
      const numbers = lines.map(line => line.match(/^\d+\. /)?.[0]);
      const target = action === "up" ? index - 1 : index + 1;
      const block = lines.splice(index, count);
      lines.splice(target, 0, ...block);
      // Moving numbered items changes the order of the text, not the list markers.
      const first = Math.min(index, other);
      if (numbers.slice(first, first + count + 1).every(Boolean)) {
        for (let i = first; i <= first + count; i++) lines[i] = lines[i].replace(/^\d+\. /, numbers[i]!);
      }
      el.setRangeText(lines.join("\n"), 0, value.length);
      const next = lines.slice(0, target).reduce((pos, line) => pos + line.length + 1, 0);
      const cursor = next + Math.min(from - start, lines[target].length);
      if (count === 1) el.setSelectionRange(cursor, cursor);
      else el.setSelectionRange(next, next + lines.slice(target, target + count).join("\n").length);
    } else {
      const stop = end < 0 ? value.length : end;
      const lines = value.slice(start, stop).split("\n");
      const numbered = action === "1. ";
      const remove = lines.every(line => numbered ? /^\d+\. /.test(line) : line.match(marker)?.[0] === action);
      const block = lines.map((line, i) => (remove ? "" : numbered ? (i + 1) + ". " : action) + line.replace(marker, "")).join("\n");
      el.setRangeText(block, start, stop, from === to ? "end" : "select");
    }
    onChange(el.value);
  }

  function handleKey(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing) return;
    if (task && (event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "b") {
      event.preventDefault();
      format("**");
    }
    const el = event.currentTarget;
    const pos = el.selectionStart;
    if (event.key !== "Enter" || event.shiftKey || pos !== el.selectionEnd) return;
    const start = value.slice(0, pos).lastIndexOf("\n") + 1;
    const line = value.slice(start, pos);
    const prefix = line.match(marker)?.[0];
    if (!prefix || prefix.startsWith("#")) return;
    event.preventDefault();
    if (line === prefix && (!value[pos] || value[pos] === "\n")) {
      el.setRangeText("", start, pos, "end");
    } else {
      const next = prefix.replace(/^\d+/, n => String(Number(n) + 1)).replace(/\[[xX]\]/, "[ ]");
      el.setRangeText("\n" + next, pos, pos, "end");
    }
    onChange(el.value);
  }

  if (preview && !value) setPreview(false);
  const collapsed = !active && !preview;
  const toggle = (
    <button type="button" className="note-preview-toggle" aria-pressed={preview}
      aria-label={preview ? "Write" : "Preview"} disabled={!value.trim()}
      onClick={event => {
        // Keep the toolbar focused while swapping the textarea and preview, even on touch.
        event.currentTarget.focus({ preventScroll: true });
        setPreview(!preview);
        if (preview) requestAnimationFrame(() => input.current?.focus());
      }}>
      {preview ? <><Pencil/><span>Write</span></> : <><Eye/><span>Preview</span></>}
    </button>
  );

  const toolbar = (
    <div className="note-tools" role="group" aria-label={task ? "Format task" : "Format notes"}>
      {!preview && tools.map(([name, Icon, action]) =>
        <button key={name} type="button" title={name} aria-label={name}
          onMouseDown={event => event.preventDefault()} onClick={() => format(action)}><Icon/></button>)}
      {toggle}
    </div>
  );

  return <div className="note-editor" data-compact={compactPlaceholder ? true : undefined}>
    {!task && !compactPlaceholder && <label className="note-heading" htmlFor={id}>{label}</label>}
    <div className="note-surface" ref={surface} onFocus={() => setActive(true)}>
      {preview ? <div className="note-preview">
        {value.trim() ? <NoteText text={value} onChange={onChange}/> : <div className="muted">Nothing to preview yet.</div>}
      </div> : (
        <textarea id={id} ref={input} rows={compactPlaceholder ? 1 : task ? 2 : 3} dir="auto" value={value} autoFocus={task === "edit"}
          aria-label={task || compactPlaceholder ? label : undefined} aria-keyshortcuts={task ? "Control+Enter Meta+Enter" : undefined}
          placeholder={compactPlaceholder ?? (task ? "What needs doing?" : "Add a note or start a list…")}
          onChange={e => onChange(e.target.value)} onKeyDown={handleKey}/>
      )}
      <div className="note-toolbar" inert={collapsed} aria-hidden={collapsed}>
        {toolbar}
      </div>
    </div>
  </div>;
}

export function NotePeek({ title, children }: { title: string; children: React.ReactNode }) {
  const [pinned, setPinned] = useState(false);
  const [anchor, setAnchor] = useState<React.CSSProperties>();
  const timer = useRef<number>(undefined);
  const id = useId();
  function hide() {
    window.clearTimeout(timer.current);
    setAnchor(undefined);
  }
  function leave() {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(hide, 160);
  }
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!anchor) return;
    const dismiss = (event: Event) => {
      if (!(event.target instanceof Element && event.target.closest(".note-float"))) hide();
    };
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", hide);
    };
  }, [anchor]);

  const card = (pinned || anchor) && <>
    <div className="modal-header note-banner">
      <MintSky layer="feature" scene="payments"/>
      <div><p className="card-kicker"><Sparkles/> Notes</p><h2 dir="auto">{title}</h2></div>
      {pinned && <button type="button" className="icon-action" aria-label="Close notes" onClick={() => setPinned(false)}>
        <WorkspaceIcon name="close"/>
      </button>}
    </div>
    <div className="note-body" tabIndex={pinned ? 0 : undefined}>{children}</div>
  </>;
  return <>
    <button type="button" className="note-beacon" aria-label={"Notes for " + title} aria-haspopup="dialog"
      aria-describedby={anchor ? id : undefined} aria-expanded={pinned}
      onClick={() => { hide(); setPinned(true); }}
      onPointerEnter={event => {
        if (event.pointerType !== "mouse" || pinned) return;
        window.clearTimeout(timer.current);
        const rect = event.currentTarget.getBoundingClientRect();
        timer.current = window.setTimeout(() => {
          const below = rect.bottom < window.innerHeight / 2;
          setAnchor({
            left: Math.max(10, Math.min(rect.left - 18, window.innerWidth - 370)),
            ...(below ? { top: rect.bottom + 4 } : { bottom: window.innerHeight - rect.top + 4 }),
            maxHeight: Math.min(360, (below ? window.innerHeight - rect.bottom : rect.top) - 16),
          });
        }, 170);
      }} onPointerLeave={leave} onKeyDown={e => { if (e.key === "Escape") hide(); }}>
      <CircleAlert/>
    </button>
    {card && createPortal(pinned ?
      <WorkspaceDialog backdropClassName="note-backdrop" className="modal note-window" aria-label={"Notes for " + title}>
        {card}
      </WorkspaceDialog> :
      <div className="note-float" id={id} role="tooltip" style={anchor}
        onPointerEnter={() => window.clearTimeout(timer.current)} onPointerLeave={leave}>{card}</div>,
    document.querySelector(".app")!)}
  </>;
}
