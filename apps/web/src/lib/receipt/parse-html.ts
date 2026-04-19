import * as cheerio from "cheerio";
import type { LineItem, ParsedReceipt } from "@trachun/shared";
import { parseMoneyFlexible } from "../money";
import { normalizeQuantity } from "../qty";
import { extractPurchasedAtFromJournalPre, pursLabelToIsoString } from "./purs-datetime";
import { parseJournalPreBlock } from "./parse-journal-pre";

const PARSER_VERSION = "html-v1";

/** QA fixture: `example.html` at monorepo root (English PURS shell + Cyrillic journal `<pre>`). */

function longestPreText($: ReturnType<typeof cheerio.load>): string {
  let preText = "";
  $("pre").each((_, el) => {
    const t = $(el).text();
    if (t.length > preText.length) preText = t;
  });
  return preText;
}

export function parsePursHtml(html: string, sourceUrl: string): ParsedReceipt {
  const $ = cheerio.load(html);

  const shopName = $("#shopFullNameLabel").first().text().trim();
  const tin = $("#tinLabel").first().text().trim();
  const invoiceNumber = $("#invoiceNumberLabel").first().text().trim();
  const totalText = $("#totalAmountLabel").first().text().trim();
  const sdc = $("#sdcDateTimeLabel").first().text().trim();
  const preText = longestPreText($);

  const specRows: { name: string; qty: string; unit: string; total: string }[] = [];
  $("table.invoice-table tbody tr").each((_, tr) => {
    const cells = $(tr).find("td").toArray();
    if (cells.length >= 4) {
      const name = $(cells[0]).text().trim();
      const qty = $(cells[1]).text().trim();
      const unit = $(cells[2]).text().trim();
      const total = $(cells[3]).text().trim();
      if (name && name !== "Name") {
        specRows.push({ name, qty, unit, total });
      }
    }
  });

  if (specRows.length > 0) {
    const purchasedAt =
      normalizeDate(sdc) ?? extractPurchasedAtFromJournalPre(preText) ?? new Date().toISOString();
    return {
      sourceUrl,
      shopName: shopName || "Unknown",
      tin: tin || undefined,
      invoiceNumber: invoiceNumber || undefined,
      purchasedAt,
      total: totalText ? parseMoneyFlexible(totalText, "RSD") : undefined,
      items: specRows.map(
        (r): LineItem => ({
          name: r.name,
          quantity: normalizeQuantity(r.qty),
          unitPrice: parseMoneyFlexible(r.unit, "RSD"),
          total: parseMoneyFlexible(r.total, "RSD"),
        }),
      ),
      parserVersion: PARSER_VERSION,
    };
  }

  const purchasedAt = normalizeDate(sdc) ?? extractPurchasedAtFromJournalPre(preText);
  return parseJournalPreBlock(preText, sourceUrl, {
    shopName: shopName || undefined,
    tin: tin || undefined,
    invoiceNumber: invoiceNumber || undefined,
    total: totalText || undefined,
    purchasedAt,
  });
}

function normalizeDate(s: string): string | undefined {
  if (!s) return undefined;
  return pursLabelToIsoString(s);
}
