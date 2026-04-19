import type { CategoryDefinition } from "@trachun/shared";
import { CATEGORIES } from "@/config/categories";
import { zenmoneyPostDiff } from "./bearer";
import { normalizeZenTitle } from "./text";
import {
  fetchZenmoneyTagsAndMerchants,
  filterExpenseCapableTags,
  newOutcomeTagRecord,
  type ZenmoneyTag,
} from "./tags-merchants";

function nowSec() {
  return Math.floor(Date.now() / 1000);
}

export type CategoryDiffRow = { id: string; title: string };
export type CategoryMatchRow = { categoryId: string; categoryLabel: string; tagId: string; tagTitle: string };

export type CategoryZenmoneyDiff = {
  ledgerUserId: number;
  matched: CategoryMatchRow[];
  onlyInZenmoney: CategoryDiffRow[];
  onlyInApp: { id: string; label: string }[];
  tagMap: Record<string, string>;
};

function tagById(tags: ZenmoneyTag[], id: string): ZenmoneyTag | undefined {
  return tags.find((t) => t.id === id);
}

/**
 * Resolves Zenmoney tag UUID for an app category using saved map first, then title match.
 */
export function resolveTagIdForCategory(
  cat: CategoryDefinition,
  expenseTags: ZenmoneyTag[],
  savedMap: Record<string, string> | undefined,
): string | null {
  const map = savedMap ?? {};
  const fromMap = map[cat.id]?.trim();
  if (fromMap) {
    const hit = tagById(expenseTags, fromMap);
    if (hit) return hit.id;
  }
  const want = normalizeZenTitle(cat.label);
  const byTitle = expenseTags.find((t) => normalizeZenTitle(t.title) === want);
  return byTitle?.id ?? null;
}

export function computeCategoryZenmoneyDiff(
  categories: CategoryDefinition[],
  allTags: ZenmoneyTag[],
  ledgerUserId: number,
  savedMap: Record<string, string> | undefined,
): CategoryZenmoneyDiff {
  const expenseTags = filterExpenseCapableTags(allTags, ledgerUserId);
  const map: Record<string, string> = { ...(savedMap ?? {}) };

  const matched: CategoryMatchRow[] = [];
  for (const cat of categories) {
    const tid = resolveTagIdForCategory(cat, expenseTags, map);
    if (tid) {
      const t = tagById(expenseTags, tid)!;
      map[cat.id] = tid;
      matched.push({
        categoryId: cat.id,
        categoryLabel: cat.label,
        tagId: t.id,
        tagTitle: t.title,
      });
    }
  }

  const matchedTagIds = new Set(matched.map((m) => m.tagId));
  const onlyInApp = categories
    .filter((c) => !matched.some((m) => m.categoryId === c.id))
    .map((c) => ({ id: c.id, label: c.label }));

  const appTitles = new Set(categories.map((c) => normalizeZenTitle(c.label)));
  const onlyInZenmoney: CategoryDiffRow[] = expenseTags
    .filter((t) => !matchedTagIds.has(t.id))
    .filter((t) => !appTitles.has(normalizeZenTitle(t.title)))
    .map((t) => ({ id: t.id, title: t.title }));

  return {
    ledgerUserId,
    matched,
    onlyInZenmoney,
    onlyInApp,
    tagMap: map,
  };
}

export async function createZenmoneyTagsForCategories(
  bearer: string,
  ledgerUserId: number,
  categories: CategoryDefinition[],
): Promise<Record<string, string>> {
  if (!categories.length) return {};
  const ts = nowSec();
  const tagPayloads = categories.map((c) => newOutcomeTagRecord(c, ledgerUserId, ts));
  await zenmoneyPostDiff(bearer, {
    currentClientTimestamp: ts,
    serverTimestamp: 0,
    tag: tagPayloads,
  });
  const map: Record<string, string> = {};
  for (let i = 0; i < categories.length; i++) {
    const cat = categories[i]!;
    const p = tagPayloads[i] as Record<string, unknown>;
    map[cat.id] = String(p.id);
  }
  return map;
}

/**
 * Marks tags deleted via the `tag` diff (Zenmoney accepts this better than the generic `deletion` envelope for tags).
 */
export async function markZenmoneyTagsDeleted(
  bearer: string,
  ledgerUserId: number,
  tagsToDelete: ZenmoneyTag[],
): Promise<unknown> {
  if (!tagsToDelete.length) return {};
  const ts = nowSec();
  const zuid = Math.trunc(ledgerUserId);
  const tag = tagsToDelete.map((t) => ({
    id: t.id,
    changed: ts,
    user: zuid,
    title: t.title.slice(0, 500),
    parent: null,
    icon: null,
    picture: null,
    color: null,
    showIncome: t.showIncome ?? false,
    showOutcome: t.showOutcome !== false,
    budgetIncome: false,
    budgetOutcome: true,
    required: null,
    deleted: true,
  }));
  return zenmoneyPostDiff(bearer, {
    currentClientTimestamp: ts,
    serverTimestamp: 0,
    tag,
  });
}

/**
 * Loads tags from Zenmoney, creates tags for any app category still missing, returns merged id map.
 */
export async function ensureZenmoneyTagsForAppCategories(
  bearer: string,
  ledgerUserId: number,
  savedMap: Record<string, string> | undefined,
): Promise<{ tagMap: Record<string, string>; diff: CategoryZenmoneyDiff }> {
  const { tags } = await fetchZenmoneyTagsAndMerchants(bearer);
  let map = { ...(savedMap ?? {}) };
  let diff = computeCategoryZenmoneyDiff(CATEGORIES, tags, ledgerUserId, map);

  if (diff.onlyInApp.length > 0) {
    const toCreate = CATEGORIES.filter((c) => diff.onlyInApp.some((o) => o.id === c.id));
    const created = await createZenmoneyTagsForCategories(bearer, ledgerUserId, toCreate);
    map = { ...map, ...created };
    const { tags: tags2 } = await fetchZenmoneyTagsAndMerchants(bearer);
    diff = computeCategoryZenmoneyDiff(CATEGORIES, tags2, ledgerUserId, map);
  }

  return { tagMap: diff.tagMap, diff };
}
