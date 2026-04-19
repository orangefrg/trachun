import { describe, expect, it } from "vitest";
import { parseAccountsFromDiffResponse } from "./accounts";

describe("parseAccountsFromDiffResponse", () => {
  it("extracts non-deleted accounts", () => {
    const json = {
      account: [
        { id: "a1", title: "Cash", instrument: 3, deleted: false },
        { id: "a2", title: "Gone", instrument: 3, deleted: true },
      ],
    };
    const rows = parseAccountsFromDiffResponse(json);
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe("a1");
    expect(rows[0].instrument).toBe(3);
  });
});
