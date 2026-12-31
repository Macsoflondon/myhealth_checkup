import { describe, expect, it } from "vitest";
import {
  fromCategoryTestItem,
  fromLegacyUnified,
  fromMedichecksTest,
  fromProviderTest,
} from "@/lib/universalTestAdapter";
import type { CategoryTestItem } from "@/components/category/CategoryPageLayout";

describe("universal card category accents", () => {
  it("resolves provider and Medichecks cards through the shared map", () => {
    expect(
      fromProviderTest({
        id: "provider",
        provider_id: "clinilabs",
        test_name: "Sports profile",
        category: "sports-performance",
        collection_routes: null,
      }).category_color,
    ).toBe("#2563EB");
    expect(
      fromMedichecksTest({
        id: "medichecks",
        testName: "Health check",
        description: null,
        biomarkerCount: 1,
        price: 20,
        collectionRoutes: [],
        sampleType: "Blood",
        slug: "health-check",
      }).category_color,
    ).toBe("#22c0d4");
  });

  it("preserves category-page and legacy colour overrides", () => {
    const item = {
      id: "category",
      badgeColor: "#7C3AED",
      provider: "Medichecks",
      testPrice: 50,
      routes: null,
      priceNum: 50,
      price: "£50",
      turnaround: "3 days",
      turnaroundDays: 3,
      biomarkerCount: 2,
      title: "Women's health test",
      desc: "Provider description",
      biomarkers: [],
      category: "Women's Health",
    } satisfies CategoryTestItem;
    expect(fromCategoryTestItem(item).category_color).toBe("#7C3AED");
    expect(
      fromLegacyUnified({
        category: "All",
        categoryColor: "#C2410C",
        name: "At-home test",
        description: "Provider description",
        biomarkers: 2,
        results: "3 days",
        collection: "Finger-prick",
        price: 50,
        routes: null,
        provider: "Medichecks",
      }).category_color,
    ).toBe("#C2410C");
  });
});
