import { PRODUCTS_KEY, releaseOrder, tag, type Product, type Release } from "../platform/shared/products";
import { formatShortDate } from "./dateFormat";
export * from "../platform/shared/products";

export const kinds = ["Plugin", "App", "Extension", "Library", "Other"];
export const plans = ["Free", "Pro", "Free + Pro"];
export const editions = (plan: string) => plan.split(" + ");

export function changeEditions(product: Product, plan: string): Product {
  if (product.plan === plan) return product;
  const { releases, pausedReleases = [], ...details } = product;
  const history = [...releases, ...pausedReleases].sort(releaseOrder);
  const active = history.filter(r => editions(plan).includes(r.edition));
  // Keep separate histories when both editions exist, even for identical version numbers.
  if (active.length && active.length < history.length) {
    return { ...details, plan, releases: active, pausedReleases: history.filter(r => r.edition !== plan) };
  }
  if (active.length || !history.length) return { ...details, plan, releases: active };
  return { ...details, plan, releases: history.map(r => ({ ...r, edition: plan })) };
}
export const options = (items: string[]) => items.map(value => ({ label: value, value }));
export const today = () => {
  const date = new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export const displayDate = (date: string) => formatShortDate(date);
export const searchText = (p: Product) => [p.name, p.summary, p.kind, p.plan, p.repo, p.website,
  ...p.releases.map(r => [tag(r.version), r.notes, r.date, r.edition].join(" "))].join(" ").toLowerCase();

export function safeLink(value: string) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
  } catch { return ""; }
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
      typeof p.archived === "boolean" && Array.isArray(p.releases) &&
      p.releases.every(r => editions(p.plan).includes(r.edition)) &&
      (p.pausedReleases === undefined || (Array.isArray(p.pausedReleases) &&
        p.pausedReleases.every(r => !editions(p.plan).includes(r.edition)))) &&
      unique(p.releases.concat(p.pausedReleases ?? [])) &&
      p.releases.concat(p.pausedReleases ?? []).every(r => strings(r.id, r.notes, r.url, r.date, r.version) && !!r.id &&
        ["Free", "Pro"].includes(r.edition) && typeof r.draft === "boolean"))) return null;
    return items;
  } catch { return null; }
}
