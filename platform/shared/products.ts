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
  githubRepoId?: number;
  githubPrivate?: boolean;
  name: string;
  kind: string;
  plan: string;
  repo: string;
  website: string;
  summary: string;
  archived: boolean;
  syncGithub?: boolean;
  releases: Release[];
  pausedReleases?: Release[];
}

export const hasPro = (p: Product) => p.plan === "Pro" || p.plan === "Free + Pro";

export interface PrivatePlugin {
  id: number;
  repo: string;
  name: string;
  summary: string;
  version: string;
  releases: { id: number; version: string; date: string; notes: string; downloads: number }[];
}

export interface PrivateScan {
  plugins: PrivatePlugin[];
  failed: boolean;
}

export interface PluginDiscovery {
  privateSource: "server" | "desktop";
  managedByHost?: boolean;
  privateChecked: number;
  privateError: string;
  privateRequested: boolean;
  privateDue: boolean;
  owner: string;
  enabled: boolean;
  scanning: boolean;
  checked: number;
  error: string;
  plugins: {
    repo: string;
    name: string;
    version: string;
    productId?: string;
    private?: boolean;
    releaseError?: string;
    status: "Imported" | "Existing" | "Archived" | "Name conflict" | "Removed";
  }[];
}

export interface Distribution {
  hasLicenses: boolean;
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
