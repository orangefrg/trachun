/** Case- and whitespace-insensitive match for Zenmoney titles vs app labels. */
export function normalizeZenTitle(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}
