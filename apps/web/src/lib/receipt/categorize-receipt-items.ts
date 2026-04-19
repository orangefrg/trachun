import type { ParsedReceipt } from "@trachun/shared";
import { CATEGORIES, DEFAULT_CATEGORY_ID } from "@/config/categories";
import { classifyUnknownItems } from "@/lib/categorize";
import { itemCacheKey } from "@/lib/receipt/normalize-item";
import { getCachedCategory, putCachedCategory } from "@/lib/repos/category-cache";

export type CategorizeReceiptOptions = {
  /** Line index (`"0"`, …) or legacy name keys override parser/cache/model for that row */
  overrides?: Record<string, string>;
};

/**
 * Fills `categoryId` on each line from UI overrides (if any), DynamoDB cache, then OpenAI for the rest.
 * Persists newly inferred categories to the per-user cache.
 */
export async function categorizeReceiptItems(
  userId: string,
  receipt: ParsedReceipt,
  options?: CategorizeReceiptOptions,
): Promise<ParsedReceipt> {
  const out = structuredClone(receipt);
  const items = out.items;
  const overrides = options?.overrides;

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    it.cacheKey = itemCacheKey(it.name);
    const o = overrides?.[String(i)] ?? overrides?.[it.name];
    if (o) {
      it.categoryId = o;
      continue;
    }
    if (it.categoryId) continue;
    const cached = await getCachedCategory(userId, it.cacheKey);
    if (cached) it.categoryId = cached.categoryId;
  }

  const missingIndices: number[] = [];
  const missingNames: string[] = [];
  for (let i = 0; i < items.length; i++) {
    if (!items[i].categoryId) {
      missingIndices.push(i);
      missingNames.push(items[i].name);
    }
  }
  if (missingNames.length > 0) {
    const classified = await classifyUnknownItems(missingNames, CATEGORIES);
    for (let j = 0; j < classified.length; j++) {
      const idx = missingIndices[j];
      const it = items[idx];
      if (!it || it.categoryId) continue;
      const c = classified[j];
      it.categoryId = c?.categoryId ?? DEFAULT_CATEGORY_ID;
      if (it.cacheKey) {
        await putCachedCategory(userId, it.cacheKey, it.name, it.categoryId);
      }
    }
  }

  for (const it of items) {
    if (!it.categoryId) it.categoryId = DEFAULT_CATEGORY_ID;
  }

  return out;
}
