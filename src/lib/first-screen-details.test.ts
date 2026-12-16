import { describe, expect, it } from "vitest";
import {
  FIRST_SCREEN_CARDS,
  firstScreenDetailIds,
} from "./first-screen-details";

describe("firstScreenDetailIds", () => {
  const tests = Array.from({ length: 40 }, (_, i) => ({
    id: `t${i}`,
    popular: i >= 35,
    detailsDeferred: i !== 36,
  }));

  it("takes the first twelve cards in the page's default order, popular first", () => {
    const ids = firstScreenDetailIds(tests);
    expect(FIRST_SCREEN_CARDS).toBe(12);
    // Five popular cards lead, one of them needs no details; seven more follow.
    expect(ids).toEqual([
      "t35",
      "t37",
      "t38",
      "t39",
      "t0",
      "t1",
      "t2",
      "t3",
      "t4",
      "t5",
      "t6",
    ]);
  });

  it("returns every deferred card when the list is short", () => {
    expect(firstScreenDetailIds(tests.slice(0, 3))).toEqual(["t0", "t1", "t2"]);
    expect(firstScreenDetailIds([])).toEqual([]);
  });
});
