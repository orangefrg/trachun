import type { ParsedReceipt } from "@trachun/shared";
import { normalizeItemNameForCache } from "./normalize-item";

export type MergedReceiptLine = {
  name: string;
  quantity: string;
  total: { amount: string; currency: string };
  categoryId?: string;
};

function parseAmount(s: string): number {
  const n = Number(String(s).replace(",", ".").trim());
  return Number.isFinite(n) ? n : NaN;
}

function mergeAmountStrings(a: string, b: string): string {
  const x = parseAmount(a);
  const y = parseAmount(b);
  if (Number.isFinite(x) && Number.isFinite(y)) return String(x + y);
  return a;
}

function mergeQuantities(parts: string[]): string {
  const nums = parts.map((p) => parseAmount(p));
  if (nums.every((n) => Number.isFinite(n))) {
    const sum = nums.reduce((s, n) => s + n, 0);
    return String(sum);
  }
  return parts.join(" + ");
}

type Acc = {
  name: string;
  total: { amount: string; currency: string };
  qtyParts: string[];
  categoryId?: string;
};

/**
 * One Zenmoney transaction per merged line: same normalized item name in one receipt is aggregated.
 */
export function mergeReceiptItemsByNormalizedName(receipt: ParsedReceipt): MergedReceiptLine[] {
  const buckets = new Map<string, Acc>();

  for (const it of receipt.items) {
    const key = normalizeItemNameForCache(it.name);
    const cur = buckets.get(key);
    if (!cur) {
      buckets.set(key, {
        name: it.name.trim(),
        total: { amount: it.total.amount, currency: it.total.currency },
        qtyParts: [it.quantity],
        categoryId: it.categoryId,
      });
    } else {
      cur.total.amount = mergeAmountStrings(cur.total.amount, it.total.amount);
      cur.qtyParts.push(it.quantity);
      if (!cur.categoryId && it.categoryId) cur.categoryId = it.categoryId;
    }
  }

  const out: MergedReceiptLine[] = [];
  for (const [, v] of buckets) {
    out.push({
      name: v.name,
      quantity: mergeQuantities(v.qtyParts),
      total: v.total,
      categoryId: v.categoryId,
    });
  }
  return out;
}
