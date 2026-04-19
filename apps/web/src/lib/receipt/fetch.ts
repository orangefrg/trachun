import { getEnv } from "../env";
import { assertAllowedReceiptUrl } from "../url-allowlist";
import { parsePursHtml } from "./parse-html";
import type { ParsedReceipt } from "@trachun/shared";
import { parseWithPlaywright } from "./playwright";

export async function fetchAndParseReceipt(url: string): Promise<ParsedReceipt> {
  const u = assertAllowedReceiptUrl(url);
  if (getEnv().RECEIPT_USE_PLAYWRIGHT) {
    return parseWithPlaywright(u.toString());
  }
  const res = await fetch(u.toString(), {
    headers: {
      "user-agent": "TrachunReceiptBot/1.0",
      accept: "text/html,application/xhtml+xml",
    },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Fetch failed: ${res.status}`);
  const html = await res.text();
  return parsePursHtml(html, u.toString());
}
