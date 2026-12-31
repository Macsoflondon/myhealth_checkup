import { describe, expect, it } from "vitest";
import { soldOutTestIdSet, withoutSoldOut } from "./sold-out-tests";

const rows = [
  { id: "sold", price: 10 },
  { id: "in-stock", price: 20 },
  { id: "unknown", price: 30 },
];
/** The listing marks one of the three as sold out (in_stock false). */
const read = () => Promise.resolve(["sold"]);

describe("the rows a ranking may choose from", () => {
  it("leaves the sold-out test out and keeps tests in stock or of unknown stock", async () => {
    expect((await withoutSoldOut(rows, read)).map((row) => row.id)).toEqual([
      "in-stock",
      "unknown",
    ]);
  });

  it("finds a sold-out test behind a per-route card id", async () => {
    expect(
      await withoutSoldOut([{ id: "sold::home_kit" }, { id: "other" }], read),
    ).toEqual([{ id: "other" }]);
  });

  it("keeps every row when nothing is sold out", async () => {
    expect(await withoutSoldOut(rows, () => Promise.resolve([]))).toEqual(rows);
  });

  it("keeps every row when the stock list cannot be read", async () => {
    const failing = () => Promise.reject(new Error("no such column"));
    expect(await withoutSoldOut(rows, failing)).toEqual(rows);
    expect((await soldOutTestIdSet(failing)).size).toBe(0);
  });

  it("keeps a row with no id", async () => {
    const noId: { id?: string; price: number }[] = [{ price: 5 }];
    expect(await withoutSoldOut(noId, read)).toEqual([{ price: 5 }]);
  });
});
