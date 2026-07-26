import { describe, expect, it } from "vitest";

import { rowsToCsv, suggestedReorderQty } from "./export";

describe("suggestedReorderQty", () => {
  it("uses reorder_qty when set", () => {
    expect(suggestedReorderQty(2, 5, 12)).toBe(12);
  });

  it("falls back to shortage vs min stock", () => {
    expect(suggestedReorderQty(2, 5, null)).toBe(3);
    expect(suggestedReorderQty(2, 5, undefined)).toBe(3);
  });

  it("returns at least 1 when low and min equals on hand", () => {
    expect(suggestedReorderQty(5, 5, null)).toBe(1);
  });

  it("returns 0 when not below min and no reorder qty", () => {
    expect(suggestedReorderQty(10, 5, null)).toBe(0);
  });
});

describe("rowsToCsv", () => {
  it("escapes quotes and commas", () => {
    const csv = rowsToCsv(
      [
        { name: 'Bulb, LED 9"', qty: 2 },
        { name: "Plain", qty: 1 },
      ],
      [
        { key: "name", header: "Name" },
        { key: "qty", header: "Qty" },
      ],
    );
    expect(csv).toBe('Name,Qty\n"Bulb, LED 9""",2\nPlain,1');
  });

  it("renders null as empty", () => {
    const csv = rowsToCsv([{ a: null, b: undefined }], [
      { key: "a", header: "A" },
      { key: "b", header: "B" },
    ]);
    expect(csv).toBe("A,B\n,");
  });
});
