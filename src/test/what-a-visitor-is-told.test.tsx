import { cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

vi.mock("@/lib/router-compat", () => ({
  Link: ({ children, to }: { children?: ReactNode; to?: string }) => (
    <a href={to}>{children}</a>
  ),
  useNavigate: () => () => {},
  useLocation: () => ({ pathname: "/", search: "" }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: queryStub(() => ({ data: [], error: null })).from,
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => undefined } },
      }),
    },
  },
}));

import { toUniversalTest } from "@/components/sections/HeroPopularTests";
import SimilarTestsSection from "@/components/tests/SimilarTestsSection";
import { LiveCatalogueComparison } from "@/design-system/live-catalogue-comparison";
import { mapHeroRows } from "@/hooks/queries/useHeroPopularTests";
import {
  UniversalTestCard,
  UniversalTestDetailModal,
} from "@/components/cards/UniversalTestCard";
import { UnifiedTestCard } from "@/components/cards/UnifiedTestCard";
import { EducationalProviderDetails } from "@/components/compare/educational-provider-details";
import { ProviderComparisonTable } from "@/components/compare/ProviderComparisonTable";
import { TestProviderPriceTable } from "@/components/compare/TestProviderPriceTable";
import ProviderTestDetailTemplate, {
  type ProviderTestData,
} from "@/components/templates/ProviderTestDetailTemplate";
import { getProviderConfig } from "@/constants/providerTestPageConfig";
import { mapProviderTestRow } from "@/lib/categoryTestMapper";
import { statesACount } from "@/lib/count-wording";
import { countLabel } from "@/lib/count-label";
import {
  describeBiomarkers,
  resolveTurnaround,
  statedBiomarkerCount,
} from "@/lib/resolve-test-fields";
import { buildTestSchema } from "@/lib/seo/structured-data";
import { toUnifiedCardProps } from "@/lib/unifiedCardAdapter";
import {
  fromCategoryTestItem,
  fromProviderTest,
  fromSearchRow,
} from "@/lib/universalTestAdapter";
import { TestDataTransformer } from "@/services/transformers/testDataTransformer";
import {
  HARD_ROWS,
  LONG_NAME,
  MEASURED,
  listedRow,
  type ListedRow,
} from "@/test/hard-rows";
import { seededQueryClient, TestProviders } from "@/test/test-providers";
import { QueryClientProvider } from "@tanstack/react-query";

/** Every surface that shows a test, given one listed row. */
const SURFACES: Record<string, (row: ListedRow) => ReactElement | null> = {
  "search card": (row) => (
    <UniversalTestCard test={fromSearchRow(row as never)} />
  ),
  "provider page card": (row) => (
    <UnifiedTestCard
      {...toUnifiedCardProps(row as never, { provider: "Clinilabs" })}
    />
  ),
  "category page card": (row) => (
    <UniversalTestCard
      test={fromCategoryTestItem(mapProviderTestRow(row as never, "#22c0d4"))}
    />
  ),
  "test dialog": (row) => (
    <UniversalTestDetailModal
      test={fromProviderTest(row as never)}
      onClose={() => undefined}
    />
  ),
  // Lists read no measurement type, and their dialog holds the names.
  "category page dialog": (row) => (
    <UniversalTestDetailModal
      test={fromCategoryTestItem({
        ...mapProviderTestRow(row as never, "#22c0d4"),
        biomarkers: row.biomarkers_list ?? [],
      })}
      onClose={() => undefined}
    />
  ),
  "test page": (row) => (
    <ProviderTestDetailTemplate
      test={row as unknown as ProviderTestData}
      providerConfig={getProviderConfig("clinilabs")!}
      isLoading={false}
    />
  ),
  "price table on the test page": (row) => (
    <TestProviderPriceTable
      testName={row.test_name}
      providers={[
        {
          id: row.id,
          providerId: row.provider_id,
          providerName: "Clinilabs",
          price: row.price,
          collection_routes: row.collection_routes,
          turnaroundTime: resolveTurnaround(row),
          biomarkerCount: statedBiomarkerCount(row) ?? undefined,
          countLabel: row.count_label,
        },
      ]}
    />
  ),
  "comparison results": (row) => {
    const test = TestDataTransformer.transformSingle(row as never);
    return test && <ProviderComparisonTable tests={[test]} />;
  },
  "guide comparison": (row) => (
    <EducationalProviderDetails
      provider={{
        id: row.id,
        providerId: "clinilabs",
        name: "Clinilabs",
        testName: row.test_name,
        headline: {} as never,
        otherRoutes: [],
        testPrice: row.price,
        turnaround: "Not stated",
        biomarkers: statedBiomarkerCount(row),
        countLabel: row.count_label,
        biomarkerNames: row.biomarkers_list ?? [],
        collection: "Not stated",
        checkedAt: null,
        review: null,
        bookingUrl: "",
      }}
    />
  ),
  "hero card on the home page": (row) => (
    <UniversalTestCard
      test={toUniversalTest(mapHeroRows([row as never])[0]!)}
    />
  ),
  "price panel on the home page": (row) => {
    const markers = describeBiomarkers(row);
    return (
      <LiveCatalogueComparison
        panel={{
          slug: "x",
          name: "x",
          methodLabel: "x",
          rows: [
            {
              id: row.id,
              provider: "Clinilabs",
              testName: row.test_name,
              price: row.price ?? 0,
              priceText: "Price not stated",
              biomarkers: markers.count,
              biomarkerLabel: markers.label,
              turnaround: row.turnaround_days_text,
              priceCheckedAt: row.price_checked_at,
            },
          ],
        }}
      />
    );
  },
  "similar tests": (row) => {
    const client = seededQueryClient();
    client.setDefaultOptions({ queries: { staleTime: Infinity } });
    client.setQueryData(
      ["similar-catalogue-tests", "general-health", undefined, undefined],
      [row],
    );
    return (
      <QueryClientProvider client={client}>
        <SimilarTestsSection category="general-health" />
      </QueryClientProvider>
    );
  },
  "structured data": (row) => (
    <pre>
      {JSON.stringify(
        buildTestSchema({
          testName: row.test_name,
          providerName: "Clinilabs",
          providerId: row.provider_id,
          url: "https://myhealthcheckup.co.uk/x",
          description: "d",
          biomarkerCount: statedBiomarkerCount(row),
          biomarkerLabel: row.count_label,
        }),
      )}
    </pre>
  ),
};

/** Dialogs open outside the container, so the whole document is read. */
const textOf = (element: ReactElement): string => {
  const { unmount } = render(element, { wrapper: TestProviders });
  const text = document.body.textContent ?? "";
  unmount();
  return text;
};

const UNITS = "biomarkers?|allergens?|cancer (?:types?|signals?)|conditions?";
const ANY_COUNT = new RegExp(String.raw`\d[\d,]* (?:${UNITS}|foods?)\b`, "i");

describe.each(Object.entries(SURFACES))("%s", (_name, surface) => {
  it.each(Object.entries(MEASURED))(
    "words what the %s row measures as every surface does",
    (key, words) => {
      const element = surface(HARD_ROWS[key as keyof typeof HARD_ROWS]);
      // A comparison leaves out a test with no price.
      if (!element) return expect(words).toBeNull();
      const text = textOf(element);
      if (words === null) return expect(text).not.toMatch(ANY_COUNT);
      expect(text).toContain(words);
      // A list that names a panel is not a number of anything.
      if (!statesACount(words)) {
        expect(text).not.toMatch(ANY_COUNT);
        expect(text).not.toMatch(/tested \(\d+\)|lists full/i);
        return;
      }
      // Nor is the number given a second unit, or shorn of its word.
      const [number] = /\d+/.exec(words) ?? [];
      const wrongUnit = new RegExp(
        String.raw`\b${number} (?!${words.replace(/^.*?\d+ /, "")})(?:${UNITS})\b`,
        "i",
      );
      expect(text).not.toMatch(wrongUnit);
      // A heading over the names uses the unit of the count beside it.
      if (/^\d+ (?:cancer|condition|allergen)/.test(words))
        expect(text).not.toMatch(/biomarkers (?:tested|included)/i);
      if (/up to/i.test(words)) {
        const bare = text.replace(/up to 150/gi, "");
        expect(bare).not.toContain("150");
      }
    },
  );
});

describe("a name that is a group of things is not one biomarker", () => {
  // Listed by Medical Diagnosis and Medichecks on 31/12/2026.
  it.each([
    [["20 Individual Allergens"]],
    [["Allergy profile 4", "Immunoglobulin E"]],
    [["Allergen macroarray panel — 300 components (extracts)"]],
  ])("%j", (biomarkers_list) => {
    const row = {
      ...HARD_ROWS.allergyMarker,
      biomarker_count: biomarkers_list.length,
      biomarkers_list,
    };
    const wrong = countLabel(biomarkers_list.length, "biomarker");
    for (const name of ["test dialog", "test page", "provider page card"]) {
      const text = textOf(SURFACES[name]!(row)!);
      expect(text, name).toContain(biomarkers_list.join(" + "));
      expect(text, name).not.toContain(wrong);
    }
  });
});

const WITHOUT_SOLD_OUT = [
  "guide comparison",
  "price panel on the home page",
  "similar tests",
];

const VISIBLE = Object.entries(SURFACES).filter(
  ([name]) => name !== "structured data",
);

describe.each(VISIBLE)("%s, for a row with little in it", (name, surface) => {
  it("states no price, count, time or stock it does not hold", () => {
    for (const key of ["empty", "zeroPrice"] as const) {
      const element = surface(HARD_ROWS[key]);
      if (!element) continue;
      const text = textOf(element);
      expect(text, key).not.toMatch(/£0(?:\.00)?\b|NaN|undefined|\bnull\b/);
      expect(text, key).not.toMatch(/\d+ (?:working )?days?\b|same day/i);
      expect(text, key).not.toMatch(/sold out|in stock|clinical review/i);
      expect(text, key).not.toMatch(/UKAS|CQC|ISO 15189/);
      expect(text, key).toMatch(/not stated/i);
    }
  });

  it("shows a sold-out test as sold out and gives it no booking link", () => {
    // These leave a sold-out test out of their list before this component
    // (withoutSoldOut in their services).
    if (WITHOUT_SOLD_OUT.includes(name)) return;
    const row = listedRow({ in_stock: false, biomarker_count: 5 });
    render(<TestProviders soldOut={[row.id]}>{surface(row)}</TestProviders>);
    expect(document.body.textContent).toContain("Sold out at the provider");
    const booking = [...document.querySelectorAll("a")].filter(
      (a) => a.href && new URL(a.href).pathname === "/products/plain-test",
    );
    expect(booking).toEqual([]);
    expect(
      screen.queryByRole("button", { name: /^Book(?! this test)/ }),
    ).toBeNull();
    cleanup();
  });

  it("shows a long name with its own marks, and marks each paid link", () => {
    const row = listedRow({ test_name: LONG_NAME, biomarker_count: 5 });
    render(<TestProviders>{surface(row)}</TestProviders>);
    // The guide shows the name beside this component, not in it.
    if (name !== "guide comparison")
      expect(document.body.textContent).toContain(LONG_NAME.slice(0, 60));
    for (const a of document.querySelectorAll("a")) {
      if (!a.href || new URL(a.href).hostname !== "www.clinilabs.co.uk")
        continue;
      expect(a.rel).toBe("noopener noreferrer sponsored");
      const seen = [...new URL(a.href).searchParams.keys()];
      expect(new Set(seen).size).toBe(seen.length);
    }
    cleanup();
  });
});

describe.each(VISIBLE)(
  "%s, on the server and in the browser",
  (_n, surface) => {
    it("says the same thing before and after it loads", () => {
      for (const [key, row] of Object.entries(HARD_ROWS)) {
        const element = surface(row);
        // A dialog opens on a press, so the server never renders one.
        if (!element || element.type === UniversalTestDetailModal) continue;
        const page = <TestProviders>{element}</TestProviders>;
        const box = document.createElement("div");
        box.innerHTML = renderToString(page);
        const sent = box.textContent;
        document.body.append(box);
        render(page, { container: box, hydrate: true });
        expect(box.textContent, key).toBe(sent);
        cleanup();
        box.remove();
      }
    });
  },
);
