import { describe, expect, it } from "vitest";
import { matchTestBySlug } from "@/utils/testSlugLookup";

const homocysteineNullId = {
  test_name: "Homocysteine Blood Test",
  provider_test_id: null,
};
const ferritin = {
  test_name: "Ferritin Blood Test",
  provider_test_id: "ferritin-blood-test",
};

describe("matchTestBySlug", () => {
  it("resolves ferritin to Ferritin Blood Test even when a null-id row is listed first", () => {
    // Regression: testId.includes("") matched the first null provider_test_id
    // row, so /clinilabs/ferritin rendered Homocysteine.
    expect(matchTestBySlug("ferritin", [homocysteineNullId, ferritin])).toBe(
      ferritin,
    );
  });

  it("returns null when nothing matches", () => {
    expect(
      matchTestBySlug("nonexistent-marker", [homocysteineNullId, ferritin]),
    ).toBeNull();
  });

  it("still wins on an exact name slug", () => {
    expect(
      matchTestBySlug("ferritin-blood-test", [homocysteineNullId, ferritin]),
    ).toBe(ferritin);
  });

  it("matches name variations before any partial provider_test_id match", () => {
    const other = {
      test_name: "Iron Studies",
      provider_test_id: "ferritin-panel-plus",
    };
    expect(matchTestBySlug("ferritin", [other, ferritin])).toBe(ferritin);
  });

  it("opens a renamed test at an address made from its earlier name", () => {
    const renamed = {
      test_name: "Essential Health Check Blood Test: 16 Biomarkers",
      provider_test_id: "general-health-blood-test-15",
      earlier_slugs: ["essential-health-mot-16-biomarkers"],
    };
    const partial = { test_name: "A", provider_test_id: "essential-health" };
    const old = "essential-health-mot-16-biomarkers";
    expect(matchTestBySlug(old, [partial, renamed])).toBe(renamed);
    expect(matchTestBySlug(old.toUpperCase(), [partial, renamed])).toBe(
      renamed,
    );
    // A test that has the name now comes before one that had it.
    const now = { test_name: "Essential Health MOT (16 Biomarkers)" };
    expect(matchTestBySlug(old, [renamed, now])).toBe(now);
    // Rows read before the column existed.
    expect(
      matchTestBySlug("zzz", [
        { test_name: "A", earlier_slugs: null },
        { test_name: "B" },
      ]),
    ).toBeNull();
  });

  it("prefers the shortest provider_test_id on partial matches", () => {
    const short = { test_name: "A", provider_test_id: "x-ferritin" };
    const long = { test_name: "B", provider_test_id: "x-ferritin-long" };
    expect(matchTestBySlug("ferritin", [long, short])).toBe(short);
    expect(matchTestBySlug("ferritin", [short, long])).toBe(short);
  });

  it("skips rows with null or blank provider_test_id in partial matching", () => {
    const blank = { test_name: "Blank Id", provider_test_id: "   " };
    expect(matchTestBySlug("zzz", [homocysteineNullId, blank])).toBeNull();
  });

  // The shape of the live references on 31/12/2026.
  const live = [
    "clinilabs-t3",
    "clinilabs-iron",
    "clinilabs-lipid-test",
    "clinilabs-pth-parathyroid-hormone",
    "environment-panel",
  ].map((provider_test_id, i) => ({ test_name: `Row ${i}`, provider_test_id }));

  it.each(["a", "t", "t3", "te", "test", "blood-test", "clinilabs", "-", ""])(
    "opens no test for %j, which could mean any or none",
    (address) => {
      expect(matchTestBySlug(address, live)).toBeNull();
    },
  );

  it("matches part of a reference by whole words only", () => {
    expect(matchTestBySlug("iron", live)).toBe(live[1]);
    expect(matchTestBySlug("IRON", live)).toBe(live[1]);
    expect(matchTestBySlug("thyroid", live)).toBeNull();
    expect(matchTestBySlug("clinilabs-iron-2025", live)).toBe(live[1]);
  });

  it("opens none when two different references fit", () => {
    const rows = [
      { test_name: "A", provider_test_id: "testosterone-cortisol" },
      { test_name: "B", provider_test_id: "advanced-testosterone-panel" },
    ];
    expect(matchTestBySlug("testosterone", rows)).toBeNull();
    expect(matchTestBySlug("testosterone", rows.slice(1))).toBe(rows[1]);
  });
});
