import { createHash } from "crypto";

export function normalizeItemNameForCache(name: string): string {
  let s = name.trim().toLowerCase().replace(/\s+/g, " ");
  s = s.replace(/\s*\/(kom|kg)\/[0-9]+\s*/gi, " ");
  s = s.replace(/\s*\([еђ]\)\s*$/i, "");
  return s.trim();
}

export function itemCacheKey(name: string): string {
  return createHash("sha256").update(normalizeItemNameForCache(name), "utf8").digest("hex").slice(0, 32);
}
