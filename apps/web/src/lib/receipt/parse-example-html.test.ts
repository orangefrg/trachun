import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parsePursHtml } from "./parse-html";

/** `example.html` at monorepo root (see repo root); supports `npm test` cwd = `apps/web` or repo root. */
function loadRootExampleHtml(): string | null {
  const candidates = [join(process.cwd(), "example.html"), join(process.cwd(), "..", "example.html")];
  for (const p of candidates) {
    if (existsSync(p)) return readFileSync(p, "utf8");
  }
  return null;
}

describe("parsePursHtml(root example.html)", () => {
  const html = loadRootExampleHtml();

  it.skipIf(html == null)("parses journal lines, SDC / Serbian time, and decodes entities in names", () => {
    const r = parsePursHtml(html!, "https://suf.purs.gov.rs/v");
    expect(r.shopName).toMatch(/0156|LIDL/i);
    expect(r.parserVersion).toBe("journal-pre-v2");
    expect(r.items.length).toBe(21);
    expect(r.purchasedAt).toMatch(/^2026-04-01T/);
    expect(r.items.some((i) => i.name.includes("Vit-Fit"))).toBe(true);
    expect(r.items.some((i) => i.name.includes("malina") && i.name.includes("&"))).toBe(true);
    const first = r.items[0]!;
    expect(first.total.currency).toBe("RSD");
    expect(Number(first.total.amount.replace(",", "."))).toBeGreaterThan(0);
  });
});
