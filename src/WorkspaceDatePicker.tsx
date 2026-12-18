import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { formatShortDate, localIsoDate, parseShortDateToIso } from "./dateFormat";
import "./WorkspaceDatePicker.css";

export interface WorkspaceDatePickerProps {
  label: string;
  value: string;
  onChange(iso: string): void;
  min?: string;
  max?: string;
  required?: boolean;
  placeholder?: string;
  clearable?: boolean;
  disabled?: boolean;
}

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

function parseIsoParts(iso: string): { year: number; month: number; day: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [year, month, day] = iso.split("-").map(Number);
  return { year, month: month - 1, day };
}

function toIso(year: number, monthIndex: number, day: number): string {
  const date = new Date(Date.UTC(year, monthIndex, day));
  const y = String(date.getUTCFullYear()).padStart(4, "0");
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function buildCalendarCells(year: number, monthIndex: number) {
  const firstWeekday = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const daysInPrev = new Date(Date.UTC(year, monthIndex, 0)).getUTCDate();
  const cells: { iso: string; day: number; outside: boolean }[] = [];

  for (let i = firstWeekday - 1; i >= 0; i--) {
    const d = daysInPrev - i;
    cells.push({ iso: toIso(year, monthIndex - 1, d), day: d, outside: true });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ iso: toIso(year, monthIndex, d), day: d, outside: false });
  }
  const trailing = cells.length % 7 === 0 ? 0 : 7 - (cells.length % 7);
  for (let d = 1; d <= trailing; d++) {
    cells.push({ iso: toIso(year, monthIndex + 1, d), day: d, outside: true });
  }
  return cells;
}

export default function WorkspaceDatePicker({
  label,
  value,
  onChange,
  min,
  max,
  required,
  placeholder = "dd/mm/yy",
  clearable = !required,
  disabled,
}: WorkspaceDatePickerProps) {
  const popoverId = useId();
  const anchorRef = useRef<HTMLSpanElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const todayIso = localIsoDate();
  const normalizedValue = parseShortDateToIso(value) ?? "";
  const formatted = normalizedValue ? formatShortDate(normalizedValue) : "";

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [pickingMonth, setPickingMonth] = useState(false);
  const [view, setView] = useState(() => {
    const base = parseIsoParts(normalizedValue) ?? parseIsoParts(todayIso)!;
    return { year: base.year, month: base.month };
  });

  function isDisabledDate(iso: string) {
    if (min && iso < min) return true;
    if (max && iso > max) return true;
    return false;
  }

  function openCalendar() {
    if (disabled) return;
    const base = parseIsoParts(normalizedValue) ?? parseIsoParts(todayIso)!;
    setView({ year: base.year, month: base.month });
    setPickingMonth(false);
    setOpen(true);
  }

  function closeCalendar() {
    setOpen(false);
    setPickingMonth(false);
  }

  function commitIso(iso: string) {
    if (!iso) {
      if (!required) onChange("");
      return;
    }
    if (isDisabledDate(iso)) return;
    onChange(iso);
    setDraft(null);
  }

  function selectDay(iso: string) {
    commitIso(iso);
    closeCalendar();
    inputRef.current?.focus({ preventScroll: true });
  }

  function shiftMonth(delta: number) {
    setView(current => {
      const next = new Date(Date.UTC(current.year, current.month + delta, 1));
      return { year: next.getUTCFullYear(), month: next.getUTCMonth() };
    });
  }

  // Position the calendar popover outside scroll containers and drawers so it never clips.
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const panel = popoverRef.current;
    if (!open || !anchor || !panel) return;

    const place = () => {
      const rect = anchor.getBoundingClientRect();
      const viewport = window.visualViewport;
      const vpTop = viewport?.offsetTop ?? 0;
      const vpHeight = viewport?.height ?? window.innerHeight;
      const vpWidth = viewport?.width ?? window.innerWidth;
      const panelWidth = Math.min(276, vpWidth - 20);
      const panelHeight = panel.offsetHeight || 308;

      const below = vpTop + vpHeight - rect.bottom - 10;
      const above = rect.top - vpTop - 10;
      const showAbove = below < panelHeight && above > below;

      const idealLeft = rect.right - panelWidth;
      const left = Math.max(10, Math.min(idealLeft, vpWidth - panelWidth - 10));
      const top = showAbove ? Math.max(vpTop + 10, rect.top - panelHeight - 6) : rect.bottom + 6;

      Object.assign(panel.style, {
        width: `${panelWidth}px`,
        left: `${left}px`,
        top: `${top}px`,
      });
    };

    const handleOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !anchor.contains(event.target) && !panel.contains(event.target)) {
        closeCalendar();
      }
    };

    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    window.visualViewport?.addEventListener("resize", place);
    document.addEventListener("pointerdown", handleOutside);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      window.visualViewport?.removeEventListener("resize", place);
      document.removeEventListener("pointerdown", handleOutside);
    };
  }, [open, pickingMonth, view.year, view.month]);

  const cells = buildCalendarCells(view.year, view.month);
  const todayDisabled = isDisabledDate(todayIso);

  return (
    <span ref={anchorRef} className="ws-date-picker">
      <input
        ref={inputRef}
        type="text"
        className="ws-date-input"
        inputMode="numeric"
        autoComplete="off"
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        value={draft ?? formatted}
        onChange={event => {
          const raw = event.target.value;
          setDraft(raw);
          if (!raw.trim()) {
            if (!required) onChange("");
            return;
          }
          const parsed = parseShortDateToIso(raw);
          if (parsed && !isDisabledDate(parsed)) {
            onChange(parsed);
            const parts = parseIsoParts(parsed);
            if (parts) setView({ year: parts.year, month: parts.month });
          }
        }}
        onBlur={() => {
          if (draft === null) return;
          const parsed = parseShortDateToIso(draft);
          if (parsed === "" && !required) onChange("");
          else if (parsed && !isDisabledDate(parsed)) onChange(parsed);
          setDraft(null);
        }}
        onKeyDown={event => {
          if (event.key === "Escape" && open) {
            event.preventDefault();
            event.stopPropagation();
            closeCalendar();
          } else if (event.key === "ArrowDown" && !open) {
            event.preventDefault();
            openCalendar();
          }
        }}
      />
      <button
        type="button"
        className="ws-date-trigger"
        disabled={disabled}
        aria-label={`Choose ${label.toLowerCase()}`}
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        onMouseDown={event => event.preventDefault()}
        onClick={() => (open ? closeCalendar() : openCalendar())}
      >
        <Calendar size={15} aria-hidden="true" />
      </button>

      {open && createPortal(
        <div
          ref={popoverRef}
          id={popoverId}
          className="ws-date-popover"
          role="dialog"
          aria-label={`${label} calendar`}
          onMouseDown={event => event.preventDefault()}
          onKeyDown={event => {
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              closeCalendar();
              inputRef.current?.focus({ preventScroll: true });
            }
          }}
        >
          <div className="ws-date-head">
            <button
              type="button"
              className="ws-date-nav"
              aria-label={pickingMonth ? "Previous year" : "Previous month"}
              onClick={() => (pickingMonth ? setView(v => ({ ...v, year: v.year - 1 })) : shiftMonth(-1))}
            >
              <ChevronLeft size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="ws-date-title"
              aria-pressed={pickingMonth}
              onClick={() => setPickingMonth(current => !current)}
            >
              {pickingMonth ? String(view.year) : `${MONTHS[view.month]} ${view.year}`}
            </button>
            <button
              type="button"
              className="ws-date-nav"
              aria-label={pickingMonth ? "Next year" : "Next month"}
              onClick={() => (pickingMonth ? setView(v => ({ ...v, year: v.year + 1 })) : shiftMonth(1))}
            >
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          </div>

          {pickingMonth ? (
            <div className="ws-date-months" role="grid" aria-label="Choose month">
              {MONTHS.map((name, idx) => (
                <button
                  key={name}
                  type="button"
                  className={idx === view.month ? "ws-date-month ws-date-month-active" : "ws-date-month"}
                  onClick={() => {
                    setView(v => ({ ...v, month: idx }));
                    setPickingMonth(false);
                  }}
                >
                  {name.slice(0, 3)}
                </button>
              ))}
            </div>
          ) : (
            <>
              <div className="ws-date-weekdays" aria-hidden="true">
                {WEEKDAYS.map(day => (
                  <span key={day}>{day}</span>
                ))}
              </div>
              <div className="ws-date-grid" role="grid" aria-label={`${MONTHS[view.month]} ${view.year}`}>
                {cells.map(cell => {
                  const selected = normalizedValue === cell.iso;
                  const isToday = todayIso === cell.iso;
                  const cellDisabled = isDisabledDate(cell.iso);
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      disabled={cellDisabled}
                      aria-label={formatShortDate(cell.iso)}
                      aria-pressed={selected}
                      className={[
                        "ws-date-cell",
                        cell.outside ? "ws-date-outside" : "",
                        isToday ? "ws-date-today" : "",
                        selected ? "ws-date-selected" : "",
                      ].filter(Boolean).join(" ")}
                      onClick={() => selectDay(cell.iso)}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          <div className="ws-date-foot">
            {clearable ? (
              <button
                type="button"
                className="ws-date-foot-btn"
                disabled={!normalizedValue}
                onClick={() => {
                  onChange("");
                  setDraft(null);
                  closeCalendar();
                }}
              >
                Clear
              </button>
            ) : <span />}
            <button
              type="button"
              className="ws-date-foot-btn ws-date-today-btn"
              disabled={todayDisabled}
              onClick={() => selectDay(todayIso)}
            >
              Today
            </button>
          </div>
        </div>,
        document.querySelector(".app") ?? document.body
      )}
    </span>
  );
}
