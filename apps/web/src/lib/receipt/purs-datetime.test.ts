import { describe, expect, it } from "vitest";
import { extractPurchasedAtFromJournalPre, parsePursDisplayDateTime, pursLabelToIsoString } from "./purs-datetime";

describe("purs-datetime", () => {
  it("parses Serbian d.m.yyyy. H:mm:ss", () => {
    const d = parsePursDisplayDateTime("22.4.2024. 21:15:31");
    expect(d).toBeDefined();
    expect(d!.getFullYear()).toBe(2024);
    expect(d!.getMonth()).toBe(3);
    expect(d!.getDate()).toBe(22);
    expect(d!.getHours()).toBe(21);
  });

  it("parses via pursLabelToIsoString", () => {
    const iso = pursLabelToIsoString("22.04.2024. 21:15:31");
    expect(iso).toMatch(/^2024-04-22T/);
  });

  it("extracts ПФР време from journal block", () => {
    const pre = `ПФР време:          22.04.2024. 21:15:31
Укупан износ: 100,00`;
    const iso = extractPurchasedAtFromJournalPre(pre);
    expect(iso).toMatch(/^2024-04-22T/);
  });
});
