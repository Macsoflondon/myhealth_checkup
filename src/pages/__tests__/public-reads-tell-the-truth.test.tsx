import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { HelmetProvider } from "react-helmet-async";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

const address = vi.hoisted(() => ({ current: "" }));
vi.mock("@/lib/router-compat", async () => {
  const { useState } = await import("react");
  return {
    Link: ({ children, to }: { children?: ReactNode; to?: string }) => (
      <a href={to}>{children}</a>
    ),
    useNavigate: () => () => {},
    useParams: () => ({ category: "thyroid" }),
    useLocation: () => ({ pathname: "/", search: "" }),
    useSearchParams: () => useState(new URLSearchParams(address.current)),
  };
});
vi.mock("@/components/layout/Header", () => ({ default: () => null }));
vi.mock("@/components/layout/Footer", () => ({ default: () => null }));
vi.mock("@/layouts/MainLayout", () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/components/sections/QuizCTABanner", () => ({ default: () => null }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: null }) }));
const db = vi.hoisted(() => ({
  from: undefined as unknown as (table: string) => unknown,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => db.from(table) },
}));

import IntelligentSearch from "@/components/search/IntelligentSearch";
import DreamHealthShowcase from "@/components/sections/DreamHealthShowcase";
import CancerComparisonPage from "../CancerComparisonPage";
import CategoryLandingPage from "../CategoryLandingPage";
import HealthBlogPage from "../HealthBlogPage";
import MedichecksMensHealthPage from "../MedichecksMensHealthPage";
import ProviderComparisonPage from "../ProviderComparisonPage";

vi.mock("@/lib/blog/blog.functions", () => ({
  getAggregatedBlogArticles: async () => {
    const { data, error } = (await db.from("articles")) as {
      data: unknown[];
      error: unknown;
    };
    if (error) throw error;
    return data;
  },
}));
let rows: Record<string, unknown[]>;
let down: boolean;

const show = (Page: ComponentType, search = "") => {
  address.current = search;
  return render(
    <HelmetProvider>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <Page />
      </QueryClientProvider>
    </HelmetProvider>,
  );
};
const test = (id: string, over: object = {}) => ({
  id,
  provider_id: "medichecks",
  test_name: `Test ${id}`,
  price: 50,
  is_addon: false,
  category: "general-health",
  category_primary: "cancer-screening",
  sample_type: "finger_prick",
  home_kit_available: true,
  turnaround_days_text: "2 working days",
  ...over,
});

beforeEach(() => {
  down = false;
  rows = {};
  db.from = queryStub((table) =>
    down
      ? { data: null, error: { message: "down" } }
      : { data: rows[table] ?? [], error: null },
  ).from;
});

describe("a read that failed is never shown as nothing found", () => {
  it.each([
    ["search", IntelligentSearch, "q=thyroid", /No matches/],
    ["cancer screening", CancerComparisonPage, "", /No tests found/],
    ["Medichecks men's health", MedichecksMensHealthPage, "", /0 products/],
    ["a category's page", CategoryLandingPage, "", /We list no test/],
    ["the blog", HealthBlogPage, "", /0 articles|No articles found/],
    ["the home page strip", DreamHealthShowcase, "", /We list no test/],
    ["provider comparison", ProviderComparisonPage, "", /0 tests|N\/A/],
  ] as const)("%s", async (_name, Page, search, wrong) => {
    down = true;
    show(Page, search);
    const message = /^We could not (load|search)/;
    expect(await screen.findByText(message)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(wrong);
    // Nor as still on its way.
    expect(document.querySelector(".animate-pulse")).toBeNull();
    down = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.queryByText(message)).toBeNull());
  });
});

it("the cancer page counts cancer types where the provider does", async () => {
  rows.unified_provider_tests = [
    test("t1", {
      test_name: "TruCheck",
      biomarker_count: 18,
      measurement_type: "cancers",
    }),
  ];
  show(CancerComparisonPage);
  expect(await screen.findByText("18 cancer types")).toBeTruthy();
  expect(document.body.textContent).not.toContain("18 biomarkers");
});

describe("provider comparison", () => {
  const choose = async (...names: string[]) => {
    for (const name of names)
      fireEvent.click(
        await screen.findByRole("checkbox", { name: `Compare ${name}` }),
      );
  };

  it("never gives one test's result time as the provider's own", async () => {
    rows.provider_tests = [
      test("a", { turnaround_days_text: "2 working days" }),
      test("b", { turnaround_days_text: "2 working days" }),
      test("c", { turnaround_days_text: "10 working days" }),
      test("d", { provider_id: "randox", turnaround_days_text: "3 days" }),
    ];
    rows.unified_provider_tests = rows.provider_tests;
    show(ProviderComparisonPage);
    await screen.findByText("3 tests");
    await choose("Medichecks", "Randox Health");
    expect(await screen.findByText("Varies by test")).toBeTruthy();
    expect(screen.queryByText("2 working days")).toBeNull();
    expect(screen.getByText("3 days")).toBeTruthy();
    expect(screen.getByText("Home kit: 3 of 3 tests")).toBeTruthy();
  });

  it("shows both tests when one provider sells two of a kind", async () => {
    const pair = [
      test("a", { test_name: "Ferritin", price: 30 }),
      test("b", { test_name: "Ferritin (venous)", price: 45 }),
      test("c", { provider_id: "randox", test_name: "Ferritin", price: 40 }),
    ];
    rows.provider_tests = pair;
    rows.unified_provider_tests = pair;
    rows.comparison_test_groups = pair.map((row) => ({
      provider_test_id: row.id,
      provider_id: row.provider_id,
      test_name: row.test_name,
      category: row.category,
      group_key: "ferritin",
      group_provider_count: 2,
    }));
    show(ProviderComparisonPage, "search=ferritin");
    expect(await screen.findByText("Ferritin (venous)")).toBeTruthy();
    for (const price of ["£30.00", "£45.00", "£40.00"])
      expect(document.body.textContent).toContain(price);
  });
});

describe("the blog's dates", () => {
  const zone = process.env["TZ"];
  afterEach(() => {
    if (zone === undefined) delete process.env["TZ"];
    else process.env["TZ"] = zone;
  });

  it("are the day the provider gave, wherever the reader is", async () => {
    // West of London a date with no time is still the day before.
    process.env["TZ"] = "America/New_York";
    expect(new Date("2026-12-18").getDate()).toBe(17);
    rows = {
      articles: [
        {
          title: "An article",
          excerpt: "",
          url: "https://medichecks.com/blogs/a",
          image: "",
          provider: "Medichecks",
          category: "Nutrition",
          date: "2026-12-18",
          checkedAt: "2026-12-31T23:30:00Z",
        },
      ],
    };
    show(HealthBlogPage);
    expect(await screen.findByText("18 December 2026")).toBeTruthy();
    expect(screen.getByText("Last checked 31/12/2026")).toBeTruthy();
  });
});
