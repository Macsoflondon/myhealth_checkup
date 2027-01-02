import { describe, expect, it } from "vitest";
import {
  inStockOnly,
  isSoldOut,
  soldOutIds,
  soldOutLast,
  SOLD_OUT_LABEL,
} from "./stock";

describe("stock, as the listing gives it", () => {
  it("is sold out only when in_stock is false", () => {
    expect(isSoldOut({ in_stock: false })).toBe(true);
    expect(isSoldOut({ in_stock: true })).toBe(false);
    expect(isSoldOut({ in_stock: null })).toBe(false);
    expect(isSoldOut({})).toBe(false);
    expect(isSoldOut(null)).toBe(false);
  });

  it("keeps in-stock and unknown tests for a ranking and drops the sold-out one", () => {
    const rows = [
      { id: "sold", in_stock: false, price: 10 },
      { id: "in", in_stock: true, price: 20 },
      { id: "unknown", in_stock: null, price: 30 },
    ];
    expect(inStockOnly(rows).map((row) => row.id)).toEqual(["in", "unknown"]);
  });

  it("lists the ids of sold-out rows only", () => {
    expect(
      soldOutIds([
        { id: "a", in_stock: false },
        { id: "b", in_stock: true },
        { id: "c", in_stock: null },
        { id: "", in_stock: false },
        { in_stock: false },
      ]),
    ).toEqual(["a"]);
  });

  it("moves the sold-out test to the end and keeps the order of the rest", () => {
    const rows = [
      { id: "sold", in_stock: false },
      { id: "in", in_stock: true },
      { id: "unknown", in_stock: null },
    ];
    expect(soldOutLast(rows, isSoldOut).map((row) => row.id)).toEqual([
      "in",
      "unknown",
      "sold",
    ]);
  });

  it("uses one label everywhere", () => {
    expect(SOLD_OUT_LABEL).toBe("Sold out at the provider");
  });
});
