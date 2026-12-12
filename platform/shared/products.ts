export const PRODUCTS_KEY = "wizard-schedules-products";

export interface Release {
  id: string;
  version: string;
  edition: string;
  date: string;
  notes: string;
  url: string;
  draft: boolean;
  githubId?: number;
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
  syncGithub?: boolean;
  releases: Release[];
}

export interface Distribution {
  checks: { edition: string; checked: number }[];
  active: number;
  downloads: number;
  github?: { checked: string; error: string; downloads: number };
  packages: { releaseId: string; edition: string; version: string; size: number; downloads: number; live: boolean }[];
}

export interface Renewal {
  id: string;
  product: string;
  name: string;
  customer: string;
  suffix: string;
  expires: string;
}

export function githubRepo(url: string) {
  return /^https:\/\/github\.com\/([\w-]+\/[\w.-]+?)(?:\.git)?\/?$/i.exec(url)?.[1] ?? "";
}

export const tag = (version: string) => /^v/i.test(version) ? version : "v" + version;
export function releaseOrder(a: Release, b: Release) {
  return Number(b.draft) - Number(a.draft) || b.date.localeCompare(a.date) ||
    tag(b.version).localeCompare(tag(a.version), "en", { numeric: true });
}
