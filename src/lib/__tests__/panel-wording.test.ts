import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import cases from "./fixtures/panel-wording.json";
import {
  describeBiomarkers,
  isPanelEntry,
  panelWording,
  statedBiomarkerCount,
} from "@/lib/resolve-test-fields";
import { measuredLabel } from "@/lib/measured-label";
import { toViewPricing } from "@/lib/viewPricing";
import { migrationFile } from "@/test/migration-file";

/**
 * The listing words a list that names a panel in the database
 * (private.is_panel_entry and private.listed_panel_label, in the listing
 * migration), so a card can say it before the names load. The site words it
 * here. Both answer the same case file: this test for the site,
 * scripts/sql-tests/run-sync-listing.sh for the database.
 */
describe("a list that names a panel", () => {
  it("reads every case entry as the case file says", () => {
    expect(cases.entries.length).toBeGreaterThanOrEqual(100);
    const wrong = cases.entries.filter(
      ({ name, panel }) => isPanelEntry(name) !== panel,
    );
    expect(wrong).toEqual([]);
  });

  it("words every case list as the case file says", () => {
    expect(cases.lists.length).toBeGreaterThanOrEqual(25);
    const wrong = cases.lists.filter(
      ({ list, count, label }) =>
        panelWording({ biomarker_count: count, biomarkers_list: list }) !==
        label,
    );
    expect(wrong).toEqual([]);
  });

  it("is worded by the database with the same patterns", () => {
    const sql = readFileSync(
      migrationFile("listing_count_wording_and_no_guessed_sample"),
      "utf8",
    );
    // The words a pattern looks for, as isPanelEntry has them.
    for (const words of [
      "(full blood count|complete blood count|fbc)",
      "(allergens|types)",
      "(profile|panel)",
      "(and|with|of|for|from|in|including|via)",
      "' tests listed, including '",
    ])
      expect(sql).toContain(words);
    expect(sql).toContain(
      "private.listed_panel_label(biomarkers_list, biomarker_count) as panel_label",
    );
  });
});

describe("the listing's words for a panel list", () => {
  const list = [
    "Full Blood Count",
    "Ferritin",
    "Iron",
    "Vitamin B12",
    "Folate",
  ];
  const words = "5 tests listed, including 1 panel";
  const view = (row: Record<string, unknown>) =>
    toViewPricing({ id: "t", price: 50, ...row }, undefined, []);

  it("reach every surface as the count label", () => {
    expect(view({ biomarker_count: 5, panel_label: words }).count_label).toBe(
      words,
    );
    // A card holds the listing's fields and no names yet.
    expect(
      measuredLabel({
        biomarker_count: 5,
        count_label: view({ biomarker_count: 5, panel_label: words })
          .count_label,
      }),
    ).toBe(words);
  });

  it("give way to the provider's own words", () => {
    expect(
      view({
        biomarker_count: 150,
        biomarker_count_qualifier: "up to",
        panel_label: words,
      }).count_label,
    ).toBe("Up to 150 biomarkers");
    expect(
      view({
        biomarker_count: 18,
        measurement_type: "cancers",
        panel_label: words,
      }).count_label,
    ).toBe("18 cancer types");
  });

  it("are absent when the listing has none", () => {
    expect(view({ biomarker_count: 5 }).count_label).toBeNull();
    expect(
      view({ biomarker_count: 5, panel_label: null }).count_label,
    ).toBeNull();
    expect(
      view({ biomarker_count: 5, panel_label: "" }).count_label,
    ).toBeNull();
    expect(view({ biomarker_count: 5, panel_label: 7 }).count_label).toBeNull();
  });

  it("count nothing on the test's own page, which holds the list", () => {
    const row = {
      biomarker_count: 5,
      biomarkers_list: list,
      count_label: words,
    };
    expect(describeBiomarkers(row)).toEqual({ count: null, label: words });
    expect(statedBiomarkerCount(row)).toBeNull();
    // Three entries or fewer are named.
    const few = {
      biomarker_count: 2,
      biomarkers_list: ["Full Blood Count", "Ferritin"],
      count_label: "Full Blood Count + Ferritin",
    };
    expect(describeBiomarkers(few)).toEqual({
      count: null,
      label: "Full Blood Count + Ferritin",
    });
    // Were the listing ever to count the panels another way, the page keeps
    // its own words and still states no number.
    expect(
      describeBiomarkers({
        ...row,
        count_label: "5 tests listed, including 2 panels",
      }),
    ).toEqual({ count: null, label: words });
  });

  it("leave a provider's own words and number alone", () => {
    // The provider counts what is inside its panels: the number stands.
    expect(
      describeBiomarkers({
        biomarker_count: 40,
        biomarkers_list: ["20 Individual Allergens", "Immunoglobulin E (IgE)"],
        count_label: "40 allergens",
      }),
    ).toEqual({ count: 40, label: "40 allergens" });
    // Its own words on a list that names a panel still stand, as before.
    expect(
      describeBiomarkers({
        biomarker_count: 5,
        biomarkers_list: list,
        count_label: "Up to 5 biomarkers",
      }),
    ).toEqual({ count: 5, label: "Up to 5 biomarkers" });
    expect(
      describeBiomarkers({ biomarker_count: 5, biomarkers_list: list }),
    ).toEqual({ count: null, label: words });
  });
});
