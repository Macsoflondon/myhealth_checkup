import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// The page around the list is not under test.
vi.mock("@/components/layout/Header", () => ({ default: () => null }));
vi.mock("@/components/layout/Footer", () => ({ default: () => null }));
vi.mock("@/components/sections/CategoryPageBottom", () => ({
  default: () => null,
}));
vi.mock("react-helmet-async", () => ({ Helmet: () => null }));

import { Shield } from "lucide-react";
import { CategoryPageLayout } from "@/components/category/CategoryPageLayout";
import { mapProviderTestRow } from "@/lib/categoryTestMapper";
import { TestProviders } from "@/test/test-providers";
import {
  UniversalTestCard,
  type UniversalTestData,
} from "../UniversalTestCard";

afterEach(cleanup);

const card = (category: string | null): UniversalTestData => ({
  id: "t-1",
  provider_id: "clinilabs",
  test_name: "Full STI Screen",
  price: 39,
  collection_routes: null,
  category,
});

describe("the category on a test card", () => {
  it.each([
    ["Sexual Health", "Sexual Health"],
    ["sexual-health", "Sexual Health"],
    ["genetic-testing", "Genetic Testing"],
    ["Vitamins & Minerals", "Vitamins & Minerals"],
    ["gut-health", "Gut Health"],
    ["Allergy", "Allergy"],
  ])("%s reads %s", (category, label) => {
    render(<UniversalTestCard test={card(category)} />, {
      wrapper: TestProviders,
    });
    expect(screen.getByTestId("category-accent-pill").textContent).toBe(label);
  });

  it.each([null, "", "no-such-page"])("%s gets no label", (category) => {
    render(<UniversalTestCard test={card(category)} />, {
      wrapper: TestProviders,
    });
    expect(screen.queryByTestId("category-accent-pill")).toBeNull();
    expect(document.body.textContent).not.toContain("General Wellness");
  });

  it("is the test's own on a page of another name", () => {
    const row = mapProviderTestRow(
      {
        id: "t-1",
        provider_id: "clinilabs",
        test_name: "Full STI Screen",
        price: 39,
        url: null,
        image_url: null,
        biomarker_count: 4,
        turnaround_days_text: null,
        is_popular: false,
        popularity_rank: null,
        sample_type: null,
        home_kit_available: null,
        clinic_visit_available: null,
        collection_routes: [],
        category: "Sexual Health",
        source_section_label: null,
        canonical_category: "sexual-health",
      },
      "#000000",
    );
    const benefit = { icon: Shield, title: "t", description: "d" };
    render(
      <CategoryPageLayout
        seoTitle="t"
        seoDescription="d"
        canonicalUrl="https://example.com"
        headline="Most popular tests"
        subtitle="s"
        tests={[row]}
        categoryAccent="Most popular tests"
        benefitsTitle="b"
        benefits={[benefit, benefit, benefit]}
        breadcrumbs={[]}
      />,
      { wrapper: TestProviders },
    );
    expect(screen.getByTestId("category-accent-pill").textContent).toBe(
      "Sexual Health",
    );
  });
});
