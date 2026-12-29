import { describe, expect, it } from "vitest";
import {
  BUNDLED_TESTS,
  planTestUpload,
  type BundledTest,
  type UploadCatalogueRow,
  type UploadPlanInput,
} from "./test-upload-plan";

const entry = (extra: Partial<BundledTest> = {}): BundledTest => ({
  id: "medichecks-testosterone",
  providerId: "medichecks",
  name: "Testosterone Blood Test",
  price: 29,
  url: "https://www.medichecks.com/products/testosterone-blood-test",
  category: "Hormone",
  ...extra,
});
const row = (extra: Partial<UploadCatalogueRow> = {}): UploadCatalogueRow => ({
  id: "row-1",
  provider_id: "medichecks",
  test_name: "Testosterone Blood Test",
  url: "https://www.medichecks.com/products/testosterone-blood-test",
  price: 19,
  is_active: true,
  ...extra,
});
const plan = (test: BundledTest, extra: Partial<UploadPlanInput> = {}) =>
  planTestUpload({
    tests: [test],
    catalogue: [],
    exclusions: [],
    retiredByHand: new Set(),
    ...extra,
  })[0];

describe("test upload plan", () => {
  it("offers a test the catalogue does not have", () => {
    expect(plan(entry())).toMatchObject({ state: "new", livePrice: null });
  });

  it("never offers a listed test, and shows today's price beside the list's", () => {
    // 28 December 2026: the old upload would have made this £19 test £29.
    expect(plan(entry(), { catalogue: [row()] })).toMatchObject({
      state: "listed",
      price: 29,
      livePrice: 19,
    });
  });

  it("matches by address first, then by name", () => {
    const renamed = row({ test_name: "Testosterone (Total) Blood Test" });
    expect(plan(entry(), { catalogue: [renamed] }).state).toBe("listed");
    const moved = row({
      url: "https://www.medichecks.com/products/total-testosterone",
    });
    expect(plan(entry(), { catalogue: [moved] }).state).toBe("listed");
    const curly = row({ test_name: "Women’s Health  Check", url: null });
    expect(
      plan(entry({ name: "Women's Health Check" }), { catalogue: [curly] })
        .state,
    ).toBe("listed");
  });

  it("does not confuse two providers' tests with the same name", () => {
    const other = row({
      provider_id: "clinilabs",
      url: "https://www.clinilabs.co.uk/products/testosterone-blood-test",
    });
    expect(plan(entry(), { catalogue: [other] }).state).toBe("new");
  });

  it("does not switch a retired test back on", () => {
    const retired = row({ is_active: false });
    expect(plan(entry(), { catalogue: [retired] })).toMatchObject({
      state: "refused",
      reason: expect.stringContaining("switched off"),
    });
    expect(
      plan(entry(), {
        catalogue: [retired],
        retiredByHand: new Set(["row-1"]),
      }).reason,
    ).toContain("Retired by hand");
  });

  it("prefers the live row when a retired duplicate shares its address", () => {
    expect(
      plan(entry(), {
        catalogue: [row({ id: "old", is_active: false }), row()],
      }).state,
    ).toBe("listed");
  });

  it.each([
    ["a homepage", "https://www.medichecks.com/", "homepage"],
    [
      "a collection page",
      "https://www.medichecks.com/collections/hormones",
      "product page",
    ],
    [
      "another site",
      "https://example.com/products/testosterone-blood-test",
      "own site",
    ],
    ["plain http", "http://www.medichecks.com/products/x", "own site"],
    ["no address at all", "", "own site"],
  ])("refuses %s", (_label, url, reason) => {
    expect(plan(entry({ url }))).toMatchObject({
      state: "refused",
      reason: expect.stringContaining(reason),
    });
  });

  it.each([0, -5, Number.NaN])("refuses a price of %s", (price) => {
    expect(plan(entry({ price }))).toMatchObject({
      state: "refused",
      reason: expect.stringContaining("no price"),
    });
  });

  it("refuses a product the owner excluded and an unknown provider", () => {
    const lml = entry({
      providerId: "london-medical-laboratory",
      url: "https://www.londonmedicallaboratory.com/product/mole-check/",
    });
    expect(
      plan(lml, {
        exclusions: [
          {
            provider_id: "london-medical-laboratory",
            product_path: "mole-check",
            reason: "Not a blood test.",
          },
        ],
      }),
    ).toMatchObject({
      state: "refused",
      reason: "Kept off the site: Not a blood test.",
    });
    expect(plan(entry({ providerId: "someone-else" })).state).toBe("refused");
  });
});

describe("the built-in list", () => {
  it("carries no description or biomarker count to write", () => {
    expect(BUNDLED_TESTS).toHaveLength(26);
    for (const test of BUNDLED_TESTS)
      expect(Object.keys(test).sort()).toEqual([
        "category",
        "id",
        "name",
        "price",
        "providerId",
        "url",
      ]);
  });

  it("offers nothing that opens a homepage", () => {
    const offered = planTestUpload({
      tests: BUNDLED_TESTS,
      catalogue: [],
      exclusions: [],
      retiredByHand: new Set(),
    }).filter((test) => test.state === "new");
    expect(offered).toHaveLength(18);
    expect(new Set(offered.map((test) => test.providerId))).toEqual(
      new Set(["medichecks"]),
    );
  });
});
