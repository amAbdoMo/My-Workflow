import { useRef, useState } from "react";
import { Check, Pipette, RotateCcw } from "lucide-react";
import {
  DEFAULT_INVOICE_ACCENT_COLOR,
  INVOICE_ACCENTS,
  INVOICE_COLOR_PRESETS,
  hexToRgb,
  hsvToRgb,
  normalizeHexColor,
  rgbToHex,
  rgbToHsv,
} from "./invoiceModel";

interface InvoiceColorPickerProps {
  value: string;
  onChange(hex: string): void;
}

export default function InvoiceColorPicker({ value, onChange }: InvoiceColorPickerProps) {
  const safeHex = normalizeHexColor(value);
  const rgb = hexToRgb(safeHex);
  const derivedHsv = rgbToHsv(rgb.r, rgb.g, rgb.b);

  const [open, setOpen] = useState(false);
  // Preserve hue while saturation or value is dragged to 0 so the spectrum doesn't jump to red.
  const [storedHue, setStoredHue] = useState(derivedHsv.h);
  const [hexDraft, setHexDraft] = useState<string | null>(null);
  const svRef = useRef<HTMLDivElement>(null);
  const hueRef = useRef<HTMLDivElement>(null);

  const hue = derivedHsv.s === 0 || derivedHsv.v === 0 ? storedHue : derivedHsv.h;
  const sat = derivedHsv.s;
  const val = derivedHsv.v;

  function emitHsv(nextH: number, nextS: number, nextV: number) {
    setStoredHue(nextH);
    setHexDraft(null);
    const nextRgb = hsvToRgb(nextH, nextS, nextV);
    onChange(rgbToHex(nextRgb.r, nextRgb.g, nextRgb.b));
  }

  function emitHex(hex: string) {
    const normalized = normalizeHexColor(hex, safeHex);
    const nextRgb = hexToRgb(normalized);
    const nextHsv = rgbToHsv(nextRgb.r, nextRgb.g, nextRgb.b);
    if (nextHsv.s > 0 && nextHsv.v > 0) setStoredHue(nextHsv.h);
    setHexDraft(null);
    onChange(normalized);
  }

  function updateSvFromPointer(clientX: number, clientY: number) {
    const box = svRef.current?.getBoundingClientRect();
    if (!box || box.width <= 0 || box.height <= 0) return;
    const x = Math.max(0, Math.min(1, (clientX - box.left) / box.width));
    const y = Math.max(0, Math.min(1, (clientY - box.top) / box.height));
    emitHsv(hue, Math.round(x * 100), Math.round((1 - y) * 100));
  }

  function updateHueFromPointer(clientX: number) {
    const box = hueRef.current?.getBoundingClientRect();
    if (!box || box.width <= 0) return;
    const x = Math.max(0, Math.min(1, (clientX - box.left) / box.width));
    emitHsv(Math.round(x * 359), sat, val);
  }

  function handleChannel(channel: "r" | "g" | "b", raw: string) {
    const parsed = Number.parseInt(raw.replace(/[^0-9]/g, ""), 10);
    const num = Number.isFinite(parsed) ? Math.max(0, Math.min(255, parsed)) : 0;
    const next = { ...rgb, [channel]: num };
    emitHex(rgbToHex(next.r, next.g, next.b));
  }

  const pureHueRgb = hsvToRgb(hue, 100, 100);
  const pureHueHex = rgbToHex(pureHueRgb.r, pureHueRgb.g, pureHueRgb.b);
  const displayedHex = (hexDraft ?? safeHex.slice(1)).toUpperCase();

  return (
    <div className="inv-color-picker">
      <div className="inv-color-bar">
        <div className="inv-color-quick" role="group" aria-label="Invoice accent color">
          {INVOICE_ACCENTS.map(option => {
            const active = safeHex === option.color;
            return (
              <button
                key={option.value}
                type="button"
                className="invoice-swatch"
                style={{ "--swatch": option.color } as React.CSSProperties}
                aria-label={option.label}
                title={option.label}
                aria-pressed={active}
                onClick={() => emitHex(option.color)}
              >
                {active && <Check size={13} strokeWidth={3} aria-hidden="true" />}
              </button>
            );
          })}
        </div>

        <div className="inv-color-trigger-wrap">
          <button
            type="button"
            className="inv-color-trigger"
            aria-expanded={open}
            aria-label="Custom accent color"
            title="Custom color picker"
            onClick={() => setOpen(current => !current)}
          >
            <span className="inv-color-chip" style={{ background: safeHex }} aria-hidden="true" />
            <span className="inv-color-pipette" aria-hidden="true">
              <Pipette size={14} />
            </span>
          </button>
          <button
            type="button"
            className="inv-color-reset"
            aria-label="Reset accent color"
            title="Reset to default Mint"
            disabled={safeHex === DEFAULT_INVOICE_ACCENT_COLOR}
            onClick={() => emitHex(DEFAULT_INVOICE_ACCENT_COLOR)}
          >
            <RotateCcw size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      {open && (
        <div className="inv-color-popover" role="group" aria-label="Custom color picker">
          <div
            ref={svRef}
            className="inv-color-sv"
            style={{ backgroundColor: pureHueHex }}
            onPointerDown={event => {
              event.currentTarget.setPointerCapture?.(event.pointerId);
              updateSvFromPointer(event.clientX, event.clientY);
            }}
            onPointerMove={event => {
              if (event.buttons !== 1 && event.pointerType === "mouse") return;
              if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
                updateSvFromPointer(event.clientX, event.clientY);
              }
            }}
          >
            <div className="inv-color-sv-white" />
            <div className="inv-color-sv-black" />
            <span
              className="inv-color-sv-thumb"
              style={{ left: `${sat}%`, top: `${100 - val}%`, backgroundColor: safeHex }}
            />
          </div>

          <div className="inv-color-hue-row">
            <div
              ref={hueRef}
              className="inv-color-hue"
              onPointerDown={event => {
                event.currentTarget.setPointerCapture?.(event.pointerId);
                updateHueFromPointer(event.clientX);
              }}
              onPointerMove={event => {
                if (event.buttons !== 1 && event.pointerType === "mouse") return;
                if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
                  updateHueFromPointer(event.clientX);
                }
              }}
            >
              <span
                className="inv-color-hue-thumb"
                style={{ left: `${(hue / 359) * 100}%`, backgroundColor: pureHueHex }}
              />
            </div>
            <span className="inv-color-preview-box" style={{ backgroundColor: safeHex }} aria-hidden="true" />
          </div>

          <div className="inv-color-fields">
            <label className="inv-color-field inv-color-hex">
              <input
                aria-label="Hex color"
                value={displayedHex}
                maxLength={7}
                spellCheck={false}
                onChange={event => {
                  const raw = event.target.value.replace(/[^0-9a-fA-F#]/g, "");
                  setHexDraft(raw.replace(/^#/, ""));
                  const clean = raw.replace(/^#/, "");
                  if (clean.length === 6) emitHex(`#${clean}`);
                }}
                onBlur={() => {
                  if (hexDraft !== null) {
                    const clean = hexDraft.replace(/^#/, "");
                    if (clean.length === 3 || clean.length === 6) emitHex(`#${clean}`);
                    else setHexDraft(null);
                  }
                }}
              />
              <span>Hex</span>
            </label>
            <label className="inv-color-field">
              <input
                aria-label="Red"
                inputMode="numeric"
                value={rgb.r}
                onChange={event => handleChannel("r", event.target.value)}
              />
              <span>R</span>
            </label>
            <label className="inv-color-field">
              <input
                aria-label="Green"
                inputMode="numeric"
                value={rgb.g}
                onChange={event => handleChannel("g", event.target.value)}
              />
              <span>G</span>
            </label>
            <label className="inv-color-field">
              <input
                aria-label="Blue"
                inputMode="numeric"
                value={rgb.b}
                onChange={event => handleChannel("b", event.target.value)}
              />
              <span>B</span>
            </label>
          </div>

          <div className="inv-color-palette" role="group" aria-label="Color presets">
            {INVOICE_COLOR_PRESETS.map(hex => {
              const active = safeHex === hex;
              return (
                <button
                  key={hex}
                  type="button"
                  className="inv-color-preset"
                  style={{ backgroundColor: hex }}
                  aria-label={`Select color ${hex}`}
                  aria-pressed={active}
                  onClick={() => emitHex(hex)}
                >
                  {active && <Check size={11} strokeWidth={3} aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
