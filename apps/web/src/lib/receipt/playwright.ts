import type { ParsedReceipt } from "@trachun/shared";
import { parsePursHtml } from "./parse-html";

export async function parseWithPlaywright(url: string): Promise<ParsedReceipt> {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: "networkidle", timeout: 60_000 });
    await page.waitForSelector("pre", { timeout: 30_000 }).catch(() => null);
    const html = await page.content();
    return parsePursHtml(html, url);
  } finally {
    await browser.close();
  }
}
