import { readdirSync, readFileSync } from "node:fs";
import { providerUrlRel } from "@/lib/affiliate/commission-disclosure";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

const none = vi.hoisted(() => () => null);
vi.mock("@/components/layout/Header", () => ({ default: none }));
vi.mock("@/components/layout/Footer", () => ({ default: none }));
vi.mock("@/components/sections/QuizCTABanner", () => ({ default: none }));
vi.mock("@/components/sections/CategoryPageBottom", () => ({ default: none }));
vi.mock("@/components/category/CategoryStandardHero", () => ({
  CategoryStandardHero: none,
}));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("react-helmet-async", () => ({
  Helmet: ({ children }: { children?: ReactNode }) => (
    <div data-testid="head">{children}</div>
  ),
}));
vi.mock("@tanstack/react-router", async (load) => ({
  ...(await load<object>()),
  useHydrated: () => true,
}));
vi.mock("@/lib/router-compat", () => ({
  Link: ({ children, to }: { children?: ReactNode; to?: string }) => (
    <a href={to}>{children}</a>
  ),
  useNavigate: () => () => {},
  useLocation: () => ({ pathname: "/", search: "" }),
  useSearchParams: () => [new URLSearchParams(), () => undefined],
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
const cancer = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock("@/services/cancer-tests", () => ({
  getCancerTests: async () => cancer.rows,
}));

import { Shield } from "lucide-react";
import { CategoryPageLayout } from "@/components/category/CategoryPageLayout";
import {
  UniversalTestCard,
  UniversalTestDetailModal,
} from "@/components/cards/UniversalTestCard";
import { EnhancedComparisonTable } from "@/components/compare/EnhancedComparisonTable";
import { GroupedTestsTable } from "@/components/compare/GroupedTestsTable";
import { ProviderComparisonTable } from "@/components/compare/ProviderComparisonTable";
import { TestProviderPriceTable } from "@/components/compare/TestProviderPriceTable";
import ProviderTestDetailTemplate, {
  type ProviderTestData,
} from "@/components/templates/ProviderTestDetailTemplate";
import { getProviderConfig } from "@/constants/providerTestPageConfig";
import { transformRawTestToEnhanced } from "@/hooks/useEnhancedComparison";
import { mapProviderTestRow } from "@/lib/categoryTestMapper";
import { buildTestHead } from "@/lib/seo/route-head";
import {
  fromCategoryTestItem,
  fromProviderTest,
  fromSearchRow,
} from "@/lib/universalTestAdapter";
import CancerComparisonPage from "@/pages/CancerComparisonPage";
import { TestDataTransformer } from "@/services/transformers/testDataTransformer";
import { listedRow, type HardRow, type ListedRow } from "@/test/hard-rows";
import { TestProviders } from "@/test/test-providers";

/** As the 79 add-ons are listed: all are Lola Health's and all are flagged. */
const addon = (over: Partial<HardRow> = {}) =>
  listedRow({
    provider_id: "lola-health",
    test_name: "Albumin",
    price: 10,
    is_addon: true,
    biomarker_count: 1,
    url: "https://lolahealth.com/products/albumin",
    ...over,
  });
const WORDS = "See this add-on at Lola Health";

const benefit = { icon: Shield, title: "t", description: "d" };
const categoryPage = (rows: ListedRow[]) => (
  <CategoryPageLayout
    seoTitle="t"
    seoDescription="d"
    canonicalUrl="https://myhealthcheckup.co.uk/tests/thyroid"
    headline="h"
    subtitle="s"
    tests={rows.map((row) => mapProviderTestRow(row as never, "#22c0d4"))}
    benefitsTitle="b"
    benefits={[benefit, benefit, benefit]}
    breadcrumbs={[]}
  />
);

const SURFACES: Record<string, (row: ListedRow) => ReactElement> = {
  "search card": (row) => (
    <UniversalTestCard test={fromSearchRow(row as never)} />
  ),
  "category page": (row) => categoryPage([row]),
  "test dialog": (row) => (
    <UniversalTestDetailModal
      test={fromProviderTest(row as never)}
      onClose={() => undefined}
    />
  ),
  "dialog of a category card": (row) => (
    <UniversalTestDetailModal
      test={fromCategoryTestItem(mapProviderTestRow(row as never, "#22c0d4"))}
      onClose={() => undefined}
    />
  ),
  "test page": (row) => (
    <ProviderTestDetailTemplate
      test={row as unknown as ProviderTestData}
      providerConfig={getProviderConfig("lola-health")!}
      isLoading={false}
    />
  ),
  "price table on a test page": (row) => (
    <TestProviderPriceTable
      testName="Albumin"
      providers={[
        {
          ...row,
          url: row.url ?? undefined,
          providerId: "lola-health",
          providerName: "Lola Health",
          turnaroundTime: "x",
        },
      ]}
    />
  ),
  "comparison results": (row) => (
    <ProviderComparisonTable
      tests={[TestDataTransformer.transformSingle(row as never)!]}
    />
  ),
  "cancer comparison table": (row) => (
    <EnhancedComparisonTable
      result={{
        tests: [transformRawTestToEnhanced(row as never)],
        bestValue: null,
        fastestResults: null,
        mostComprehensive: null,
        biomarkerOverlap: [],
        uniqueBiomarkers: {},
      }}
      onRemoveTest={() => undefined}
      onBookTest={() => undefined}
    />
  ),
  "grouped table": (row) => (
    <GroupedTestsTable
      tests={[
        {
          ...row,
          testName: row.test_name,
          provider: row.provider_id,
          homeKitAvailable: false,
          clinicVisitAvailable: false,
          url: row.url ?? undefined,
          biomarkerCount: 1,
        },
      ]}
    />
  ),
  "cancer page": (row) => {
    cancer.rows = [row];
    return <CancerComparisonPage />;
  },
};

const open = async (name: string, row: ListedRow) => {
  render(<TestProviders>{SURFACES[name]!(row)}</TestProviders>);
  if (name === "grouped table")
    fireEvent.click(screen.getAllByText("Albumin")[0]!);
  if (name === "cancer page") await screen.findAllByText("Albumin");
};

/** What each control says to the eye and to a screen reader. */
const controls = () =>
  [...document.querySelectorAll<HTMLElement>("a, button")].map((element) => ({
    element,
    said: [element.textContent ?? "", element.getAttribute("aria-label") ?? ""],
  }));
const BOOKS = /\b(?:book|order|buy)\b/i;

afterEach(cleanup);

describe.each(Object.keys(SURFACES))("an add-on on the %s", (name) => {
  it("has a control that shows it at its provider, and none that books it", async () => {
    const row = addon();
    await open(name, row);
    const found = controls();
    expect(
      found.flatMap(({ said }) => said).filter((words) => BOOKS.test(words)),
    ).toEqual([]);
    const see = found.filter(({ said }) => said[0]!.trim() === WORDS);
    expect(see.length).toBeGreaterThan(0);
    for (const { element, said } of see) {
      // The name starts with the words on the control (WCAG 2.5.3).
      expect(said[1]).toBe(`${WORDS}: Albumin (opens in a new tab)`);
      // Forty characters and more: on one line they leave a narrow card.
      expect(element.className).not.toContain("whitespace-nowrap");
      expect(element.className).not.toMatch(/(?:^| )h-\d/);
      if (!(element instanceof HTMLAnchorElement)) continue;
      const href = new URL(element.href);
      expect(href.origin + href.pathname).toBe(row.url);
      expect(element.dataset.affiliateTestId).toBe(row.id);
      expect(element.rel).toBe(providerUrlRel(row.url));
    }
  });

  it("still offers to book a test sold on its own", async () => {
    await open(name, addon({ is_addon: false }));
    expect(document.body.textContent).not.toContain("add-on");
    expect(
      controls().some(({ said }) => said.some((words) => BOOKS.test(words))),
    ).toBe(true);
  });
});

describe("an add-on's own page", () => {
  it("says it is added to a panel, and nowhere offers to book it", () => {
    render(<TestProviders>{SURFACES["test page"]!(addon())}</TestProviders>);
    const text = document.body.textContent!;
    expect(text).toContain(
      "You add Albumin to one of Lola Health's panels on the Lola Health website.",
    );
    expect(text).not.toMatch(/Book (?:this|your)|You book/);
  });

  it("is no product and has no offer in structured data", () => {
    const types = (isAddon: boolean) =>
      JSON.stringify(
        buildTestHead({
          providerId: "lola-health",
          providerName: "Lola Health",
          testId: "x",
          testName: "Albumin",
          priceGbp: 10,
          isAddon,
        }).scripts.map((script) => JSON.parse(script.children)),
      );
    expect(types(false)).toMatch(/"Product".*"Offer"/);
    expect(types(true)).not.toMatch(/"Product"|"Offer"/);
  });
});

it("a category page lists an add-on, and gives it no offer in structured data", () => {
  const panel = addon({ is_addon: false, test_name: "Panel", price: 90 });
  render(<TestProviders>{categoryPage([addon(), panel])}</TestProviders>);
  const data = JSON.parse(
    screen.getByTestId("head").querySelector("script")!.textContent!,
  );
  expect(data.mainEntity.numberOfItems).toBe(2);
  expect(
    data.mainEntity.itemListElement.map(
      (entry: { item: { name: string } }) => entry.item.name,
    ),
  ).toEqual(["Panel"]);
});

it("every file that decides a booking link takes its words from one place", () => {
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return files(path);
      return /\.tsx$/.test(entry.name) && !/\.test\./.test(entry.name)
        ? [path]
        : [];
    });
  const LINK =
    /\bcanBookDirect\(|\bonBookTest\(|<ProviderBookingLink\b|\bbuildProviderBookingUrl\(|href=\{\w+\.(?:url|bookingUrl)\}/;
  const NO_BOOKING_OF_AN_ADD_ON = [
    // The link itself shows the words its caller gives it.
    "src/components/booking/ProviderBookingLink.tsx",
    // selectEducationalProviders() leaves every add-on out, and its own test
    // holds that (educational-test-catalogue.test.ts).
    "src/components/compare/ProviderComparisonSidebar.tsx",
    "src/components/compare/ProviderPriceComparison.tsx",
    // Articles, and the admin's pages.
    "src/components/sections/CategoryGuides.tsx",
    "src/pages/HealthBlogPage.tsx",
    "src/components/admin/NormalizeCategoriesCard.tsx",
    "src/components/control/page-reads-panel.tsx",
    "src/pages/AdminBiomarkerAuditPage.tsx",
    "src/pages/AdminBiomarkerValidationPage.tsx",
    "src/pages/AdminTestMapperPage.tsx",
  ];
  const linking = files("src").filter((file) =>
    LINK.test(readFileSync(file, "utf8")),
  );
  expect(linking).toEqual(expect.arrayContaining(NO_BOOKING_OF_AN_ADD_ON));
  const deciding = linking.filter(
    (file) => !NO_BOOKING_OF_AN_ADD_ON.includes(file),
  );
  expect(deciding.length).toBeGreaterThanOrEqual(7);
  expect(
    deciding.filter(
      (file) => !/\bbookingWords\(/.test(readFileSync(file, "utf8")),
    ),
  ).toEqual([]);
});
