import { describe, expect, it } from "vitest";
import {
  mapProviderTestRow,
  mapProviderTestRowVariants,
  type ProviderTestRow,
} from "@/lib/categoryTestMapper";

/**
 * Regression guard for a real bug found during the 2026-10-20 test-card audit
 * (pass 3): `mapProviderTestRow`'s `collection` label fell through to the
 * literal string "Home Kit" whenever `clinic_visit_available` was falsy —
 * including when `home_kit_available` was ALSO false (or null), which is
 * exactly the "neither option confirmed" case the fallback should read as
 * unknown, not default to either option. Live on 2 real Medichecks rows at
 * the time this was found (`provider_tests` where both flags are falsy).
 *
 * This label round-trips: `mapProviderTestRow` turns the two booleans into a
 * `collection` string, and `fromCategoryTestItem`/`fromLegacyUnified` in
 * `universalTestAdapter.ts` turn that string back into booleans via a regex
 * match. A test here guards the string; `unifiedCardAdapter.price.test.ts`
 * is the sibling precedent for this style of adapter-chain regression test.
 */

const BASE_ROW: ProviderTestRow = {
  id: "row-1",
  provider_id: "medichecks",
  test_name: "Example Test",
  description: null,
  price: 49,
  base_price: null,
  url: "https://example.com/test",
  image_url: null,
  biomarker_count: 5,
  biomarkers_list: null,
  turnaround_days_text: "3 working days",
  is_popular: false,
  popularity_rank: null,
  sample_type: null,
  home_kit_available: null,
  clinic_visit_available: null,
  collection_routes: [],
  category: null,
  source_section_label: null,
  canonical_category: null,
};

describe("mapProviderTestRow collection-label honesty", () => {
  it("keeps all 36 supplied biomarkers instead of counting a six-marker preview", () => {
    const biomarkers = Array.from({ length: 36 }, (_, i) => `Marker ${i + 1}`);
    const item = mapProviderTestRow(
      { ...BASE_ROW, biomarker_count: 36, biomarkers_list: biomarkers },
      "",
    );
    expect(item.biomarkerCount).toBe(36);
    expect(item.biomarkers).toEqual(biomarkers);
  });

  it("lists the kit and the blood draw apart, each with its own prices", () => {
    const items = mapProviderTestRowVariants(
      {
        ...BASE_ROW,
        collection_routes: [
          {
            route: "home_kit",
            label: "At-home kit",
            cost: "included",
            fee: 0,
            total: 49,
          },
          {
            route: "clinic",
            label: "Clinic blood draw",
            cost: "added",
            fee: 35,
            total: 84,
          },
          {
            route: "home_visit",
            label: "Nurse home visit",
            cost: "added",
            fee: 59,
            total: 108,
          },
        ],
      },
      "",
    );
    expect(
      items.map((item) => [item.price, item.priceNum, item.testPrice]),
    ).toEqual([
      ["£49.00 (At-home kit)", 49, 49],
      ["£84.00 (Clinic visit)", 84, 49],
    ]);
    expect(items[1].collection).toBe("Clinic or nurse home visit");
    expect(items[1].routes?.map((offer) => offer.total)).toEqual([84, 108]);
  });

  it("neither flag true (both false) reads as unknown, not 'Home Kit'", () => {
    const row: ProviderTestRow = {
      ...BASE_ROW,
      home_kit_available: false,
      clinic_visit_available: false,
    };
    const item = mapProviderTestRow(row, "#000000");
    expect(item.collection).toBe("Not stated");
  });

  it("neither flag set (both null) also reads as unknown", () => {
    const row: ProviderTestRow = {
      ...BASE_ROW,
      home_kit_available: null,
      clinic_visit_available: null,
    };
    const item = mapProviderTestRow(row, "#000000");
    expect(item.collection).toBe("Not stated");
  });

  it("home_kit_available alone true still says 'Home Kit'", () => {
    const row: ProviderTestRow = {
      ...BASE_ROW,
      home_kit_available: true,
      clinic_visit_available: false,
    };
    const item = mapProviderTestRow(row, "#000000");
    expect(item.collection).toBe("Home Kit");
  });

  it("clinic_visit_available alone true still says 'Clinic'", () => {
    const row: ProviderTestRow = {
      ...BASE_ROW,
      home_kit_available: false,
      clinic_visit_available: true,
    };
    const item = mapProviderTestRow(row, "#000000");
    expect(item.collection).toBe("Clinic");
  });

  it("both true still says 'Home Kit / Clinic'", () => {
    const row: ProviderTestRow = {
      ...BASE_ROW,
      home_kit_available: true,
      clinic_visit_available: true,
    };
    const item = mapProviderTestRow(row, "#000000");
    expect(item.collection).toBe("Home Kit / Clinic");
  });
});
