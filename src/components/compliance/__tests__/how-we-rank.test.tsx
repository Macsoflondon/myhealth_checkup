// /how-we-rank names each list's sort options and standard order. These tests
// render the real controls and compare them with what the page says. Until
// 02/01/2027 the page listed two sorts that did not exist and named a default
// that category pages never used.
import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import HowWeRank from "@/components/compliance/HowWeRank";
import { AffiliateCommissionNote } from "@/components/compliance/AffiliateCommissionNote";
import { CategoryPageLayout } from "@/components/category/CategoryPageLayout";
import { GroupedTestsTable } from "@/components/compare/GroupedTestsTable";
import { ProviderComparisonTable } from "@/components/compare/ProviderComparisonTable";
import IntelligentSearch from "@/components/search/IntelligentSearch";
import { defaultFilters } from "@/hooks/queries/useCompareTestsData";
import { providers } from "@/constants/providers";
import {
  BEST_SELLER_PROVIDERS,
  BEST_SELLERS_PER_PROVIDER,
  MEDICHECKS_SORTS,
} from "@/lib/listing-order";
import {
  MAX_POPULAR_PER_PROVIDER,
  POPULAR_SOURCES,
} from "../../../../supabase/functions/_shared/scrape/popular-lists";

const nothing = vi.hoisted(() => () => null);
vi.mock("@/lib/router-compat", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => (
    <a href={to}>{children}</a>
  ),
  useSearchParams: () => [new URLSearchParams("q=thyroid"), vi.fn()],
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: "/", search: "" }),
}));
vi.mock("react-helmet-async", () => ({ Helmet: nothing }));
vi.mock("@/components/layout/Header", () => ({ default: nothing }));
vi.mock("@/components/layout/Footer", () => ({ default: nothing }));
vi.mock("@/components/category/CategoryStandardHero", () => ({
  CategoryStandardHero: nothing,
}));
vi.mock("@/components/sections/CategoryPageBottom", () => ({
  default: nothing,
}));
vi.mock("@/components/cards/UniversalTestCard", () => ({
  UniversalTestCard: nothing,
}));
vi.mock("@/hooks/queries/useTestDetailsByIds", () => ({
  useTestDetailsByIds: () => ({}),
}));
vi.mock("@/hooks/queries/useActiveTestCount", () => ({
  useActiveTestCount: () => null,
}));
vi.mock("@/lib/universalTestAdapter", () => ({
  fromSearchRow: (row: unknown) => row,
  fromCategoryTestItem: (row: unknown) => row,
}));
const searchRows = vi.hoisted(() => [
  { id: "a", price: 20, collection_routes: null },
]);
vi.mock("@/hooks/queries/useTestsQuery", () => ({
  useSearchTestsQuery: () => ({ data: searchRows, isFetching: false }),
}));

const show = (node: ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      {node}
    </QueryClientProvider>,
  );

/** What the page says about one list. */
function claimed(surface: string) {
  const { container, unmount } = show(<HowWeRank />);
  const card = container.querySelector(`[data-surface="${surface}"]`);
  const result = {
    standard: card?.querySelector("[data-standard-order]")?.textContent,
    choices: [...(card?.querySelectorAll("li") ?? [])].map(
      (item) => item.textContent,
    ),
  };
  unmount();
  return result;
}

const selectState = () => {
  const select = screen.getByRole<HTMLSelectElement>("combobox");
  return {
    standard: select.selectedOptions[0]?.textContent,
    choices: [...select.options].map((option) => option.textContent),
  };
};

describe("/how-we-rank against the real sort controls", () => {
  beforeEach(() => vi.clearAllMocks());

  it("category pages", () => {
    const said = claimed("category");
    expect(said.standard).toBe("Most popular");
    show(
      <CategoryPageLayout
        seoTitle="t"
        seoDescription="d"
        canonicalUrl="u"
        headline="h"
        subtitle="s"
        tests={[]}
        benefitsTitle="b"
        benefits={[] as never}
        breadcrumbs={[]}
      />,
    );
    expect(selectState()).toEqual(said);
  });

  it("the search page", () => {
    const said = claimed("search");
    show(<IntelligentSearch />);
    expect(selectState()).toEqual(said);
  });

  it("the side-by-side table", () => {
    const said = claimed("table");
    show(<ProviderComparisonTable tests={[]} />);
    const buttons = within(
      screen.getByRole("group", { name: "Sort tests" }),
    ).getAllByRole("button");
    expect(buttons.map((button) => button.textContent)).toEqual(said.choices);
    expect(
      buttons.find((b) => b.getAttribute("aria-pressed") === "true")
        ?.textContent,
    ).toBe(said.standard);
  });

  it("the table of test types", () => {
    const said = claimed("grouped");
    expect(said.standard).toBe("Most providers first");
    const row = (id: string, testName: string, provider: string) => ({
      id,
      testName,
      provider,
      price: 10,
      collection_routes: null,
      is_addon: false,
      biomarkerCount: 1,
      gpReviewIncluded: false,
    });
    const { container } = show(
      <GroupedTestsTable
        tests={
          [
            row("1", "Alpha", "medichecks"),
            row("2", "Zinc", "medichecks"),
            row("3", "Zinc", "randox"),
          ] as never
        }
      />,
    );
    // A heading that sorts says so (aria-sort) and holds a real button.
    const headings = [...container.querySelectorAll("th[aria-sort]")].map(
      (cell) => cell.querySelector("button")?.textContent,
    );
    expect(headings).toEqual(said.choices);
    expect(container.querySelector("tbody tr")?.textContent).toMatch(/Zinc/);
  });

  it("the compare page, which has no sort control", () => {
    expect(claimed("compare")).toEqual({
      standard: "Price, lowest first",
      choices: [],
    });
    expect(defaultFilters.sortBy).toBe("price-asc");
    const page = readFileSync("src/pages/CompareTests.tsx", "utf8");
    expect(page).not.toMatch(/<select|sortBy|setSort/i);
  });

  it("the Medichecks men's health page", () => {
    const said = claimed("medichecks");
    expect(said.standard).toBe("Most biomarkers");
    expect(said.choices).toEqual(MEDICHECKS_SORTS.map(({ label }) => label));
    expect(
      readFileSync("src/pages/MedichecksMensHealthPage.tsx", "utf8"),
    ).toMatch(
      /useState<MedichecksSortOption>\(\s*DEFAULT_MEDICHECKS_SORT,?\s*\)/,
    );
    expect(
      readFileSync(
        "src/components/providers/medichecks/SortControl.tsx",
        "utf8",
      ),
    ).toMatch(/MEDICHECKS_SORTS\.map/);
  });
});

describe("/how-we-rank on popularity, payment and labelling", () => {
  it("names the providers whose best-seller list we really read", () => {
    expect(BEST_SELLER_PROVIDERS.map(({ id }) => id).sort()).toEqual(
      POPULAR_SOURCES.map(({ providerId }) => providerId).sort(),
    );
    expect(BEST_SELLERS_PER_PROVIDER).toBe(MAX_POPULAR_PER_PROVIDER);
    const { container } = show(<HowWeRank />);
    expect(container.textContent).toContain(
      `from ${POPULAR_SOURCES.length} of the ${providers.length} providers`,
    );
  });

  it("shows the commission note in the words the lists use", () => {
    const note = show(<AffiliateCommissionNote />);
    const words = note.container.textContent ?? "";
    note.unmount();
    show(<HowWeRank />);
    expect(screen.getByText(words)).toBeInTheDocument();
  });

  it("no list is ordered by commission, affiliate status or clicks", () => {
    for (const file of [
      "src/services/category-catalogue.ts",
      "src/services/mapped-category-catalogue.ts",
      "src/services/provider-grid-tests.ts",
      "src/services/homepage-test-showcase.ts",
      "src/services/homepage-comparison-service.ts",
      "src/services/CompareService.ts",
      "src/services/blood-tests-hub.ts",
      "src/services/queryBuilders/testQueryBuilder.ts",
      "src/hooks/usePopularTestsFromDatabase.ts",
      "src/hooks/queries/useAllTests.ts",
      "src/hooks/queries/useAtHomeTests.ts",
      "src/hooks/queries/useRecommendedTests.ts",
      "src/hooks/queries/useCompareTestsData.ts",
      "src/hooks/queries/useProvidersByTestType.ts",
      "src/lib/homepage-provider-selection.ts",
      "src/components/category/CategoryPageLayout.tsx",
      "src/components/compare/ProviderComparisonTable.tsx",
      "src/components/compare/GroupedTestsTable.tsx",
      "src/components/compare/TestProviderPriceTable.tsx",
      "supabase/functions/scrape-popular-tests/index.ts",
      "supabase/functions/_shared/scrape/popular-lists.ts",
      "supabase/functions/_shared/test-match.ts",
    ]) {
      const code = readFileSync(file, "utf8").replace(
        /AffiliateCommissionNote/g,
        "",
      );
      expect(code, file).not.toMatch(
        /affiliate_|isAffiliate|commission_|AFFILIATE_PROVIDERS|affiliate-config|click_count|sponsored["']?\s*:/,
      );
    }
  });

  it("keeps the clinical review date apart from the date of the wording", () => {
    const { container } = show(<HowWeRank />);
    expect(container.textContent).toContain("Last reviewed October 2026");
    expect(container.textContent).toMatch(
      /Text updated \d{2}\/\d{2}\/\d{4}\. The clinical review above was of the earlier wording/,
    );
  });
});
