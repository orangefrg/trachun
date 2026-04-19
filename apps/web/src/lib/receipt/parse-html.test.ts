import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parsePursHtml } from "./parse-html";

describe("parsePursHtml", () => {
  it("parses embedded journal block", () => {
    const path = fileURLToPath(new URL("./__fixtures__/receipt-sample.html", import.meta.url));
    const html = readFileSync(path, "utf8");
    const r = parsePursHtml(html, "https://suf.purs.gov.rs/v");
    expect(r.shopName.length).toBeGreaterThan(0);
    expect(r.items.length).toBeGreaterThanOrEqual(3);
    expect(r.total?.currency).toBe("RSD");
  });
});
