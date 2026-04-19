import type { Money } from "@trachun/shared";

/** Parses amounts like `3,445.25` (US) or `3445,25` / `3.445,25` (RS style). */
export function parseMoneyFlexible(raw: string, currency: string = "RSD"): Money {
  const s = raw.replace(/\s/g, "").trim();
  if (!s) return { amount: "0", currency };

  const hasComma = s.includes(",");
  const hasDot = s.includes(".");

  if (hasComma && hasDot) {
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) {
      const int = s.replace(/\./g, "").replace(",", ".");
      return { amount: normalizeDecimal(int), currency };
    }
    const int = s.replace(/,/g, "");
    return { amount: normalizeDecimal(int), currency };
  }
  if (hasComma && !hasDot) {
    const parts = s.split(",");
    if (parts.length === 2 && parts[1].length <= 2) {
      const int = parts[0].replace(/\./g, "");
      return { amount: normalizeDecimal(`${int}.${parts[1]}`), currency };
    }
    return { amount: normalizeDecimal(s.replace(/\./g, "").replace(",", ".")), currency };
  }
  return { amount: normalizeDecimal(s), currency };
}

function normalizeDecimal(s: string): string {
  const n = Number(s);
  if (Number.isFinite(n)) return String(n);
  return "0";
}
