import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { WorkspaceIcon } from "./WorkspaceNavigation";
import "./WorkspaceSelect.css";

interface Option { value: string; label: string; count?: number }
interface SelectProps {
  label: string;
  value: string;
  options: Option[];
  onChange(value: string): void;
  disabled?: boolean;
  editable?: boolean;
  placeholder?: string;
  filterOnly?: boolean;
  sensitive?: boolean;
}

export default function WorkspaceSelect({ label, value, options, onChange, disabled, editable, placeholder, filterOnly, sensitive }: SelectProps) {
  const id = useId();
  const field = useRef<HTMLSpanElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const typing = useRef({ text: "", time: 0 });
  const choices = editable && query ? options.filter(item => item.label.toLowerCase().includes(query.toLowerCase())) : options;
  const selected = options.findIndex(item => item.value === value);
  const open = !disabled && index !== null && choices.length > 0;
  const active = Math.min(index ?? -1, choices.length - 1);

  function close() {
    setIndex(null);
    setQuery("");
  }

  function choose(option: Option) {
    onChange(option.value);
    close();
    field.current?.querySelector<HTMLElement>('[role="combobox"]')?.focus({ preventScroll: true });
  }

  // Draw outside the scrolling table and drawer so neither clips the options.
  useLayoutEffect(() => {
    const anchor = field.current;
    const list = menu.current;
    if (!open || !anchor || !list) return;
    const place = () => {
      const rect = anchor.getBoundingClientRect();
      const viewport = window.visualViewport;
      const top = viewport?.offsetTop ?? 0;
      const bottom = top + (viewport?.height ?? window.innerHeight);
      const width = Math.min(rect.width, window.innerWidth - 24);
      const below = bottom - rect.bottom - 14;
      const above = rect.top - top - 14;
      const up = below < Math.min(list.scrollHeight + 2, 260) && above > below;
      Object.assign(list.style, {
        width: width + "px",
        left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)) + "px",
        top: (up ? rect.top - 6 : rect.bottom + 6) + "px",
        transform: up ? "translateY(-100%)" : "none",
        maxHeight: Math.max(0, Math.min(260, up ? above : below)) + "px",
      });
    };
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !anchor.contains(event.target) && !list.contains(event.target)) close();
    };
    place();
    // The task toolbar can move the category field while its menu is open.
    const tasks = anchor.closest(".todo-view");
    const resize = tasks && typeof ResizeObserver !== "undefined" ? new ResizeObserver(place) : null;
    if (tasks) resize?.observe(tasks);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    window.visualViewport?.addEventListener("resize", place);
    document.addEventListener("pointerdown", outside);
    return () => {
      resize?.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      window.visualViewport?.removeEventListener("resize", place);
      document.removeEventListener("pointerdown", outside);
    };
  }, [open, choices.length]);

  useLayoutEffect(() => {
    if (open) menu.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function navigate(event: React.KeyboardEvent) {
    const { key } = event;
    if (event.nativeEvent.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
    if (key === "Escape" && open) {
      event.stopPropagation();
      close();
    } else if (key === "ArrowDown" || key === "ArrowUp") {
      const step = key === "ArrowDown" ? 1 : -1;
      if (!open) setIndex(Math.max(0, selected));
      else if (active < 0) setIndex(step > 0 ? 0 : choices.length - 1);
      else setIndex((active + step + choices.length) % choices.length);
    } else if (open && !editable && (key === "Home" || key === "End")) {
      setIndex(key === "Home" ? 0 : choices.length - 1);
    } else if (open && active >= 0 && (key === "Enter" || (!editable && key === " "))) {
      choose(choices[active]);
    } else if (!editable && key.length === 1 && key !== " ") {
      const now = Date.now();
      const text = (now - typing.current.time < 600 ? typing.current.text : "") + key.toLowerCase();
      typing.current = { text, time: now };
      const match = options.findIndex(option => option.label.toLowerCase().startsWith(text));
      if (match >= 0) setIndex(match);
    } else return;
    event.preventDefault();
  }

  const control = {
    role: "combobox",
    "aria-label": label,
    "aria-expanded": open,
    "aria-controls": open ? id : undefined,
    "aria-activedescendant": open && active >= 0 ? id + "-" + active : undefined,
    disabled,
    onBlur: close,
    onKeyDown: navigate,
  };

  return (
    <span ref={field} className="workspace-select">
      {editable ? (
        <input {...control} className={sensitive ? "private-input" : undefined} required placeholder={placeholder} autoComplete="off" dir="auto" aria-autocomplete="list" value={value}
          onClick={event => { if (!open && filterOnly) event.currentTarget.select(); setQuery(""); setIndex(Math.max(0, selected)); }}
          onChange={event => {
            setQuery(event.target.value);
            setIndex(filterOnly ? 0 : -1);
            onChange(event.target.value);
          }} />
      ) : (
        <button {...control} type="button" className="client-select-button" onClick={() => open ? close() : setIndex(Math.max(0, selected))}>
          <span dir="auto" className={sensitive && value && !open ? "private-blur" : undefined}>{options[selected]?.label ?? value}</span>
          <WorkspaceIcon name="down" />
        </button>
      )}
      {editable && options.length > 0 && <WorkspaceIcon name="down" />}
      {open && createPortal(
        <div ref={menu} className="client-select-menu workspace-select-menu" role="listbox" id={id} aria-label={label}
          onMouseDown={event => event.preventDefault()}>
          {choices.map((option, i) => (
            <div key={option.value} id={id + "-" + i} role="option" aria-selected={value === option.value}
              className={i === active ? "client-option client-option-active" : "client-option"}
              onClick={() => choose(option)}>
              <span dir="auto">{option.label}</span>
              {option.count !== undefined
                ? <b aria-hidden="true" className="client-option-count">{option.count}</b>
                : value === option.value && <WorkspaceIcon name="check" />}
            </div>
          ))}
        </div>,
        document.querySelector(".app") ?? document.body
      )}
    </span>
  );
}
