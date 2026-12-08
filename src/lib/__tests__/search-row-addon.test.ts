import { describe, expect, it } from "vitest";
import { fromSearchRow, type SearchTestRow } from "@/lib/universalTestAdapter";

const row = (over: Partial<SearchTestRow>): SearchTestRow => ({
  id: "1",
  provider_id: "lola-health",
  test_name: "Hepatitis B Surface Antigen (Active Infection)",
  category: null,
  canonical_category: null,
  description: null,
  biomarkers_list: null,
  biomarker_count: 1,
  price: 10,
  url: null,
  url_verified: null,
  image_url: null,
  sample_type: null,
  turnaround_days_text: null,
  home_kit_available: null,
  clinic_visit_available: null,
  is_addon: null,
  collection_options: null,
  home_phlebotomy_cost: null,
  ...over,
});

describe("search results mark add-on tests", () => {
  it("flags a row the provider marks as an add-on", () => {
    expect(fromSearchRow(row({ is_addon: true })).is_addon).toBe(true);
  });

  it("flags a Lola row listed under the add-on category without the flag", () => {
    expect(
      fromSearchRow(row({ is_addon: false, category: "add-on" })).is_addon,
    ).toBe(true);
  });

  it("leaves a standalone test unflagged", () => {
    expect(
      fromSearchRow(
        row({ provider_id: "medichecks", is_addon: false, category: "Liver" }),
      ).is_addon,
    ).toBe(false);
  });
});
