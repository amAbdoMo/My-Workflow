export const PRODUCTS_KEY = "wizard-schedules-products";

export interface Release {
  id: string;
  version: string;
  edition: string;
  date: string;
  notes: string;
  url: string;
  draft: boolean;
}

export interface Product {
  id: string;
  name: string;
  kind: string;
  plan: string;
  repo: string;
  website: string;
  summary: string;
  archived: boolean;
  hadPro?: boolean;
  releases: Release[];
}

export const kinds = ["Plugin", "App", "Extension", "Library", "Other"];
export const plans = ["Free", "Pro", "Free + Pro"];
export const editions = (plan: string) => plan.split(" + ");
export const options = (items: string[]) => items.map(value => ({ label: value, value }));
export const today = () => {
  const date = new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export const displayDate = (date: string) => date.split("-").reverse().join("/");
export const tag = (version: string) => /^v/i.test(version) ? version : "v" + version;
export const searchText = (p: Product) => [p.name, p.summary, p.kind, p.plan, p.repo, p.website,
  ...p.releases.map(r => [tag(r.version), r.notes, r.date, r.edition].join(" "))].join(" ").toLowerCase();

export function safeLink(value: string) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
  } catch { return ""; }
}

export function releaseOrder(a: Release, b: Release) {
  return Number(b.draft) - Number(a.draft) || b.date.localeCompare(a.date) ||
    tag(b.version).localeCompare(tag(a.version), "en", { numeric: true });
}

export function changelog(items: Release[]) {
  return items.map(r => "## " + tag(r.version) + " · " + r.edition + " · " + r.date +
    (r.draft ? " (draft)" : "") + "\n\n" + r.notes + (r.url ? "\n\n" + r.url : "")).join("\n\n").trim();
}

export function readProducts(): Product[] | null {
  try {
    const items: Product[] = JSON.parse(localStorage.getItem(PRODUCTS_KEY) ?? "[]");
    const strings = (...values: unknown[]) => values.every(value => typeof value === "string");
    const unique = (list: { id: string }[]) => new Set(list.map(item => item.id)).size === list.length;
    if (!Array.isArray(items) || !unique(items) || !items.every(p =>
      strings(p.id, p.name, p.summary, p.repo, p.website) && !!p.id && plans.includes(p.plan) && kinds.includes(p.kind) &&
      typeof p.archived === "boolean" && Array.isArray(p.releases) && unique(p.releases) &&
      p.releases.every(r => strings(r.id, r.notes, r.url, r.date, r.version) && !!r.id &&
        editions(p.plan).includes(r.edition) && typeof r.draft === "boolean"))) return null;
    return items;
  } catch { return null; }
}
