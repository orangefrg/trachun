/** Serbian-style decimal quantities like `0,582` or `1`. */
export function normalizeQuantity(raw: string): string {
  const s = raw.replace(/\s/g, "").trim();
  if (!s) return "0";
  if (s.includes(",") && !s.includes(".")) {
    const parts = s.split(",");
    if (parts.length === 2 && parts[1].length <= 3) {
      return `${parts[0].replace(/\./g, "")}.${parts[1]}`;
    }
  }
  return s.replace(/\./g, "").replace(",", ".");
}
