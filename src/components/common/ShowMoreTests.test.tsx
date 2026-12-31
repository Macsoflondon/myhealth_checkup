import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { gridTests } = vi.hoisted(() => ({ gridTests: vi.fn() }));
vi.mock("@/services/provider-grid-tests", () => ({
  getProviderGridTests: gridTests,
}));
vi.mock("@/lib/viewPricing", () => ({
  loadViewPricing: async () => new Map(),
  mergeActiveRows: (rows: object[]) =>
    rows.map((row) => ({ ...row, collection_routes: [] })),
}));
vi.mock("@/components/cards/UnifiedTestCard", () => ({
  UnifiedTestCard: () => <p data-testid="card" />,
}));
vi.mock("@/components/cards/UniversalTestCard", () => ({
  UniversalTestCard: () => <p data-testid="card" />,
}));
vi.mock("@/components/layout/Header", () => ({ default: () => null }));
vi.mock("@/components/layout/Footer", () => ({ default: () => null }));
vi.mock("@/components/sections/CategoryPageBottom", () => ({
  default: () => null,
}));
vi.mock("@/components/category/CategoryStandardHero", () => ({
  CategoryStandardHero: () => null,
}));
vi.mock("@/components/category/CategoryFilters", () => ({
  CategoryFilters: ({ resultCount }: { resultCount: number }) => (
    <p>{resultCount} results</p>
  ),
}));
vi.mock("@/hooks/queries/useProviderRatings", () => ({
  useProviderRatings: () => ({ getRating: () => undefined }),
}));
vi.mock("@/hooks/queries/useTestDetailsByIds", () => ({
  useTestDetailsByIds: () => ({}),
}));
vi.mock("react-helmet-async", () => ({
  Helmet: (_: { children: ReactNode }) => null,
}));

import { Shield } from "lucide-react";
import {
  CategoryPageLayout,
  type CategoryTestItem,
} from "@/components/category/CategoryPageLayout";
import { ProviderTestsGrid } from "@/components/providers/ProviderTestsGrid";
import { TestProviders } from "@/test/test-providers";

const cards = () => screen.queryAllByTestId("card").length;
const more = () => screen.queryByRole("button", { name: /^Show \d+ more/ });

describe("a long category page", () => {
  const benefit = { icon: Shield, title: "t", description: "d" };
  const layout = (count: number, headline = "h") => (
    <TestProviders>
      <CategoryPageLayout
        seoTitle="t"
        seoDescription="d"
        canonicalUrl="https://myhealthcheckup.co.uk/tests/thyroid"
        headline={headline}
        subtitle="s"
        tests={Array.from(
          { length: count },
          (_, index) =>
            ({
              id: `t${index}`,
              providerId: "medichecks",
              provider: "Medichecks",
              badgeColor: "#000",
              testPrice: 10,
              routes: null,
              priceNum: 10,
              price: "£10",
              turnaround: "Not stated",
              turnaroundDays: 999,
              biomarkerCount: 1,
              title: `t${index}`,
              desc: "",
              biomarkers: [],
              category: "Thyroid",
            }) satisfies CategoryTestItem,
        )}
        benefitsTitle="b"
        benefits={[benefit, benefit, benefit]}
        breadcrumbs={[]}
      />
    </TestProviders>
  );

  it("starts with 24 cards, says how many there are and adds the rest on request", () => {
    const view = render(layout(50));
    expect(cards()).toBe(24);
    screen.getByText("50 results");
    screen.getByText("Showing 24 of 50 tests");
    fireEvent.click(more()!);
    expect(cards()).toBe(48);
    expect(more()!.textContent).toBe("Show 2 more tests");
    fireEvent.click(more()!);
    expect(cards()).toBe(50);
    expect(more()).toBeNull();
    // Another list starts from its first tests.
    view.rerender(layout(30, "another"));
    expect(cards()).toBe(24);
  });

  it("shows a short list whole, with no button", () => {
    render(layout(24));
    expect(cards()).toBe(24);
    expect(more()).toBeNull();
  });
});

describe("a provider's tests that could not be read", () => {
  beforeEach(() => gridTests.mockReset());
  const grid = () =>
    render(
      <TestProviders>
        <ProviderTestsGrid
          providerSlug="clinilabs"
          providerDisplayName="Clinilabs"
        />
      </TestProviders>,
    );

  it("says so and offers another try", async () => {
    gridTests.mockRejectedValueOnce(new Error("timeout"));
    grid();
    expect((await screen.findByRole("alert")).textContent).toBe(
      "We could not load these tests.",
    );
    gridTests.mockResolvedValue([{ id: "a", test_name: "Ferritin", url: "u" }]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByTestId("card");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows nothing for a provider with no tests", async () => {
    gridTests.mockResolvedValue([]);
    const { container } = grid();
    await vi.waitFor(() => expect(container.textContent).toBe(""));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
