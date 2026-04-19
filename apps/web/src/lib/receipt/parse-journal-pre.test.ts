import { describe, expect, it } from "vitest";
import { parseJournalPreBlock } from "./parse-journal-pre";

describe("parseJournalPreBlock", () => {
  it("parses product lines that start with a digit (weight/size prefix)", () => {
    const pre = `============ ФИСКАЛНИ РАЧУН ============
Назив   Цена         Кол.         Укупно
10G C KVASAC SUVI KO (Ђ)              
        47,99          1           47,99
METRO PARADAJZ KG KG (Е)                
       259,99      0,685          178,09
----------------------------------------
Укупан износ:                   226,08
`;
    const r = parseJournalPreBlock(pre, "https://suf.purs.gov.rs/v", {});
    expect(r.items.map((i) => i.name)).toContain("10G C KVASAC SUVI KO (Ђ)");
    expect(r.items.some((i) => i.name.includes("METRO PARADAJZ"))).toBe(true);
    expect(r.items).toHaveLength(2);
  });

  it("does not treat a numeric-only center line as a product name", () => {
    const pre = `============ ФИСКАЛНИ РАЧУН ============
               102864104                
     METRO CASH & CARRY DOO BEOGRAD     
Артикли
========================================
Назив   Цена         Кол.         Укупно
METRO JAGODA KG KG (Е)                  
       549,99      0,655          360,24
----------------------------------------
Укупан износ:                   360,24
`;
    const r = parseJournalPreBlock(pre, "https://suf.purs.gov.rs/v", {});
    expect(r.items.map((i) => i.name)).not.toContain("102864104");
    expect(r.items.some((i) => i.name.includes("METRO JAGODA"))).toBe(true);
  });
});
