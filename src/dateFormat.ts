export function localIsoDate(now = new Date()): string {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

/** Format any ISO (YYYY-MM-DD...), DD/MM/YYYY, or DD/MM/YY date string as dd/mm/yy. */
export function formatShortDate(value?: string | null): string {
  const trimmed = (value || "").trim();
  if (!trimmed) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const [year, month, day] = trimmed.slice(0, 10).split("-");
    return `${day}/${month}/${year.slice(-2)}`;
  }
  const slash = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (slash) {
    const day = slash[1].padStart(2, "0");
    const month = slash[2].padStart(2, "0");
    const year = slash[3].slice(-2).padStart(2, "0");
    return `${day}/${month}/${year}`;
  }
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return trimmed;
  return formatShortDate(localIsoDate(new Date(parsed)));
}

/** Parse dd/mm/yy, dd/mm/yyyy, or yyyy-mm-dd into strict ISO YYYY-MM-DD (or "" if empty, null if invalid). */
export function parseShortDateToIso(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split("-").map(Number);
    const check = new Date(Date.UTC(y, m - 1, d));
    if (check.getUTCFullYear() === y && check.getUTCMonth() === m - 1 && check.getUTCDate() === d) {
      return trimmed;
    }
    return null;
  }
  const match = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function isoToDmyFull(iso: string): string {
  const trimmed = iso.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const [year, month, day] = trimmed.split("-");
  return `${day}/${month}/${year}`;
}
