import { describe, expect, it } from "vitest";
import { deltaFor, isLowStock } from "./transactions";

describe("deltaFor", () => {
  it("adds for received, returned, initial", () => {
    expect(deltaFor("received", 5)).toBe(5);
    expect(deltaFor("returned", 3)).toBe(3);
    expect(deltaFor("initial", 10)).toBe(10);
  });

  it("subtracts for used, damaged, disposed", () => {
    expect(deltaFor("used", 4)).toBe(-4);
    expect(deltaFor("damaged", 1)).toBe(-1);
    expect(deltaFor("disposed", 2)).toBe(-2);
  });

  it("normalizes sign on user input", () => {
    expect(deltaFor("received", -5)).toBe(5);
    expect(deltaFor("used", -4)).toBe(-4);
  });

  it("passes signed deltas through for adjustments and corrections", () => {
    expect(deltaFor("count_adjustment", -3)).toBe(-3);
    expect(deltaFor("correction", 2)).toBe(2);
  });

  it("is net zero for transfer", () => {
    expect(deltaFor("transfer", 7)).toBe(0);
  });

  it("rejects non-finite quantities", () => {
    expect(() => deltaFor("used", Number.NaN)).toThrow();
    expect(() => deltaFor("used", Number.POSITIVE_INFINITY)).toThrow();
  });
});

describe("isLowStock", () => {
  it("is low when quantity is at or below the minimum", () => {
    expect(isLowStock(3, 3)).toBe(true);
    expect(isLowStock(2, 3)).toBe(true);
    expect(isLowStock(4, 3)).toBe(false);
  });

  it("is never low without a positive minimum", () => {
    expect(isLowStock(0, null)).toBe(false);
    expect(isLowStock(0, 0)).toBe(false);
  });
});
