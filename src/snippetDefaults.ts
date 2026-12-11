import type { Snippet } from "../platform/shared/contracts";
import seedSnippets from "./seedSnippets.json";
import generalSnippets from "./generalSnippets.json";

const ALL_SEED_SNIPPETS = [...seedSnippets, ...generalSnippets];

function normalizeSeedLookup(value: unknown) {
  return String(value || "")
    .toLowerCase()
    .replace(/\.[^.]+$/g, "")
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, " ")
    .trim();
}

function collapseWhitespace(value: unknown) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function buildSeedMaps() {
  const byId = new Map<string, Snippet>();
  const byTitle = new Map<string, Snippet>();

  ALL_SEED_SNIPPETS.forEach((snippet) => {
    byId.set(snippet.id, snippet);
    byTitle.set(`${normalizeSeedLookup(snippet.category)}::${normalizeSeedLookup(snippet.title)}`, snippet);
    byTitle.set(`${normalizeSeedLookup(snippet.category)}::${normalizeSeedLookup(snippet.filename)}`, snippet);
  });

  return { byId, byTitle };
}

function findMatchingSeedSnippet(snippet: Snippet, seedMaps: ReturnType<typeof buildSeedMaps>) {
  if (seedMaps.byId.has(snippet.id)) return seedMaps.byId.get(snippet.id);

  const category = normalizeSeedLookup(snippet.category);
  const title = normalizeSeedLookup(snippet.title);
  const filename = normalizeSeedLookup(snippet.filename);

  return seedMaps.byTitle.get(`${category}::${title}`) || seedMaps.byTitle.get(`${category}::${filename}`) || null;
}

function shouldRefreshSeedSnippet(snippet: Snippet, seed?: Snippet) {
  if (!seed) return false;

  const content = String(snippet.content || "");
  const seedContent = String(seed.content || "");
  const contentLines = content.split(/\r?\n/).length;
  const seedLines = seedContent.split(/\r?\n/).length;
  const hasBrokenEncoding = content.includes("�");
  const isMuchFlatterThanSeed = seedLines > 3 && contentLines <= 2;
  const hasFlattenedSeedContent = isMuchFlatterThanSeed && collapseWhitespace(content) === collapseWhitespace(seedContent);

  return hasBrokenEncoding || hasFlattenedSeedContent || (isMuchFlatterThanSeed && normalizeSeedLookup(snippet.title) === normalizeSeedLookup(seed.title));
}


export function upgradeSnippets(saved: Snippet[], { addCommerce, addGeneral, restoreCategories, repair }: Record<"addCommerce" | "addGeneral" | "restoreCategories" | "repair", boolean>) {
  const snippets = [...saved];
  const ids = new Set(saved.map(item => item.id));
  for (const group of [addCommerce && seedSnippets, addGeneral && generalSnippets]) {
    if (group) snippets.push(...group.filter(item => !ids.has(item.id)));
  }
  if (!restoreCategories && !repair) return snippets;
  const generalIds = new Set(generalSnippets.map(item => item.id));
  const maps = buildSeedMaps();
  return snippets.map(item => {
    const snippet = restoreCategories && generalIds.has(item.id) ? { ...item, category: "General" } : item;
    const seed = findMatchingSeedSnippet(snippet, maps);
    if (!seed || !repair || !shouldRefreshSeedSnippet(snippet, seed)) return snippet;
    const { title, category, filename, content } = seed;
    return { ...snippet, title, category, filename, content, updatedAt: new Date().toISOString() };
  });
}
