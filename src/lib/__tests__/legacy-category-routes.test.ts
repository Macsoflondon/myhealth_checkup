import { describe, expect, it } from "vitest";
import { legacyCategoryTarget } from "../legacy-category-routes";

describe("legacyCategoryTarget", () => {
  it("sends old category slugs to the page that replaced them", () => {
    expect(legacyCategoryTarget("heart")).toBe("/tests/heart");
    expect(legacyCategoryTarget("Heart-Health")).toBe("/tests/heart");
    expect(legacyCategoryTarget("fertility")).toBe("/fertility-tests");
  });

  it("returns null for slugs that never existed", () => {
    expect(legacyCategoryTarget("not-a-category")).toBeNull();
    expect(legacyCategoryTarget("constructor")).toBeNull();
    expect(legacyCategoryTarget("__proto__")).toBeNull();
  });
});
