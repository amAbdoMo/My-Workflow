const SNIPPET_SEED_KEY = "wizard-schedule-snippets-seeded";
const GENERAL_SNIPPET_SEED_KEY = "wizard-schedule-general-snippets-seeded";
const GENERAL_SNIPPET_CATEGORY_RESTORE_KEY = "wizard-schedule-general-snippets-categories-restored-v1";
const SNIPPET_ENCODING_REPAIR_KEY = "wizard-schedule-snippets-encoding-repaired";
const SNIPPET_CONTENT_REPAIR_KEY = "wizard-schedule-snippets-content-repaired-v2";

const key = "wizard-schedule-snippets";
const flags = [SNIPPET_SEED_KEY, GENERAL_SNIPPET_SEED_KEY, GENERAL_SNIPPET_CATEGORY_RESTORE_KEY,
  SNIPPET_ENCODING_REPAIR_KEY, SNIPPET_CONTENT_REPAIR_KEY];

export async function prepareSnippets() {
  const existing = localStorage.getItem(key);
  if (existing !== null) {
    if (!Array.isArray(JSON.parse(existing))) throw new Error("Invalid saved snippet list");
    // A newly connected device gets a complete library from the server, including deletions.
    const applied = flags.filter(flag => localStorage.getItem(flag)).length;
    if (applied === 0 || applied === flags.length) return;
  }
  const { upgradeSnippets } = await import("./snippetDefaults");
  const original = localStorage.getItem(key);
  const saved = JSON.parse(original ?? "[]");
  if (!Array.isArray(saved)) throw new Error("Invalid saved snippet list");
  const next = upgradeSnippets(saved, {
    addCommerce: original === null || !localStorage.getItem(SNIPPET_SEED_KEY),
    addGeneral: original === null || !localStorage.getItem(GENERAL_SNIPPET_SEED_KEY),
    restoreCategories: !localStorage.getItem(GENERAL_SNIPPET_CATEGORY_RESTORE_KEY),
    repair: !localStorage.getItem(SNIPPET_ENCODING_REPAIR_KEY) || !localStorage.getItem(SNIPPET_CONTENT_REPAIR_KEY),
  });
  if (JSON.stringify(next) !== original) localStorage.setItem(key, JSON.stringify(next));
  for (const flag of flags) localStorage.setItem(flag, "1");
}
