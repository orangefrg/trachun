import type { LineItem, Money, ParsedReceipt } from "@trachun/shared";
import { parseMoneyFlexible } from "../money";
import { normalizeQuantity } from "../qty";

const PARSER_VERSION = "journal-pre-v2";

/**
 * Parses the Cyrillic fiscal block inside the Journal <pre> on PURS pages.
 */
export function parseJournalPreBlock(
  preText: string,
  sourceUrl: string,
  meta: { shopName?: string; purchasedAt?: string; total?: string; invoiceNumber?: string; tin?: string },
): ParsedReceipt {
  const lines = preText
    .split(/\r?\n/)
    .map((l) => l.replace(/\u00a0/g, " ").trim())
    .filter(Boolean);

  const items: LineItem[] = [];
  let pendingName: string | null = null;

  const lineRe = /^([\d.,]+)\s+([\d.,]+)\s+([\d.,]+)\s*$/;
  /** Lines that are only amounts/spaces (e.g. centered PIB "102864104") — not product titles. */
  const numericOnlyLine = /^[\d.,:\s]+$/;

  for (const line of lines) {
    if (/^[-=]+$/.test(line) || line.includes("ФИСКАЛНИ") || line.includes("КРАЈ")) continue;
    if (line.startsWith("Укупан") || line.startsWith("Платна") || line.startsWith("Ознака")) {
      pendingName = null;
      continue;
    }
    const m = line.match(lineRe);
    if (m && pendingName) {
      const unit = m[1];
      const qty = m[2];
      const total = m[3];
      items.push({
        name: pendingName,
        quantity: normalizeQuantity(qty),
        unitPrice: parseMoneyFlexible(unit, "RSD"),
        total: parseMoneyFlexible(total, "RSD"),
      });
      pendingName = null;
      continue;
    }
    if (!m && !lineRe.test(line)) {
      if (line.length > 2 && !numericOnlyLine.test(line)) {
        pendingName = line;
      }
    }
  }

  const totalMoney = meta.total ? parseMoneyFlexible(meta.total, "RSD") : undefined;

  return {
    sourceUrl,
    shopName: meta.shopName ?? "Unknown",
    tin: meta.tin,
    invoiceNumber: meta.invoiceNumber,
    purchasedAt: meta.purchasedAt ?? new Date().toISOString(),
    total: totalMoney,
    items,
    parserVersion: PARSER_VERSION,
  };
}
