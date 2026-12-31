import { cleanup, render, screen } from "@testing-library/react";
import { Shield } from "lucide-react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

const ratings = vi.hoisted(() => ({
  current: {} as Record<string, { rating: number }>,
}));

// The page around the list is not under test.
vi.mock("@/components/layout/Header", () => ({ default: () => null }));
vi.mock("@/components/layout/Footer", () => ({ default: () => null }));
vi.mock("@/components/sections/CategoryPageBottom", () => ({
  default: () => null,
}));
vi.mock("../CategoryStandardHero", () => ({
  CategoryStandardHero: () => null,
}));
vi.mock("@/hooks/queries/useProviderRatings", () => ({
  useProviderRatings: () => ({
    getRating: (id: string) => ratings.current[id] ?? null,
  }),
}));
vi.mock("@/hooks/queries/useTestDetailsByIds", () => ({
  useTestDetailsByIds: () => ({}),
}));
vi.mock("react-helmet-async", () => ({
  Helmet: ({ children }: { children: ReactNode }) => (
    <div data-testid="head">{children}</div>
  ),
}));
vi.mock("@/components/cards/UniversalTestCard", () => ({
  UniversalTestCard: ({ test }: { test: { id: string } }) => (
    <p data-testid="card">{test.id}</p>
  ),
}));

import { TestProviders } from "@/test/test-providers";
import {
  CategoryPageLayout,
  type CategoryTestItem,
} from "../CategoryPageLayout";

const item = (
  id: string,
  price: number,
  inStock?: boolean | null,
): CategoryTestItem => ({
  inStock,
  id,
  providerId: "medichecks",
  provider: "Medichecks",
  badgeColor: "#000",
  testPrice: price,
  routes: null,
  priceNum: price,
  price: `£${price}`,
  turnaround: "Not stated",
  turnaroundDays: 999,
  biomarkerCount: 1,
  title: id,
  desc: "",
  biomarkers: [],
  category: "Thyroid",
});
const benefit = { icon: Shield, title: "t", description: "d" };

const page = (
  soldOut: string[],
  tests = [item("a::home_kit", 10, true), item("b", 20, true)],
) => {
  render(
    <TestProviders soldOut={soldOut}>
      <CategoryPageLayout
        seoTitle="t"
        seoDescription="d"
        canonicalUrl="https://myhealthcheckup.co.uk/tests/thyroid"
        headline="h"
        subtitle="s"
        tests={tests}
        benefitsTitle="b"
        benefits={[benefit, benefit, benefit]}
        breadcrumbs={[]}
      />
    </TestProviders>,
  );
  const data = JSON.parse(
    screen.getByTestId("head").querySelector("script")!.textContent!,
  );
  return {
    order: screen.getAllByTestId("card").map((card) => card.textContent),
    offers: data.mainEntity.itemListElement.map(
      (entry: {
        item: { name: string; offers: { availability?: string } };
      }) => [entry.item.name, entry.item.offers.availability],
    ),
  };
};

describe("a sold-out test on a category page", () => {
  it("comes last and is marked sold out in the page's structured data", () => {
    const { order, offers } = page(["a"]);
    expect(order).toEqual(["b", "a::home_kit"]);
    expect(offers).toEqual([
      ["b", "https://schema.org/InStock"],
      ["a::home_kit", "https://schema.org/SoldOut"],
    ]);
  });

  it("changes nothing when no test is known to be sold out", () => {
    const { order, offers } = page([]);
    expect(order).toEqual(["a::home_kit", "b"]);
    expect(offers.flat()).not.toContain("https://schema.org/SoldOut");
  });

  it("says nothing about stock that is not known, and never calls it in stock", () => {
    const { offers } = page(
      [],
      [
        item("on sale", 10, true),
        item("empty", 20, null),
        item("absent", 30),
        item("sold out on its own row", 40, false),
      ],
    );
    expect(offers).toEqual([
      ["on sale", "https://schema.org/InStock"],
      ["empty", undefined],
      ["absent", undefined],
      ["sold out on its own row", "https://schema.org/SoldOut"],
    ]);
  });
});

describe("ratings on a category page", () => {
  const options = () =>
    [...document.querySelectorAll("option")].map((o) => o.textContent);

  it("offers to sort by rating only when a provider on the page has one", () => {
    // Nothing refreshes the stored ratings until a Trustpilot key is set, so
    // from 08/01/2027 no provider has one to show.
    ratings.current = {};
    page([]);
    expect(options()).not.toContain("Highest rated");
    expect(options()).toContain("Most popular");
    cleanup();
    ratings.current = { medichecks: { rating: 4.5 } };
    page([]);
    expect(options()).toContain("Highest rated");
    ratings.current = {};
  });
});

describe("a test with no price on a category page", () => {
  it("is shown, and is not a product in the structured data", () => {
    const { order, offers } = page(
      [],
      [item("priced", 10, true), { ...item("unpriced", 0), priceNum: null }],
    );
    expect(order).toEqual(["priced", "unpriced"]);
    expect(offers).toEqual([["priced", "https://schema.org/InStock"]]);
  });
});
