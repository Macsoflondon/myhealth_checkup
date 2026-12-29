import "@testing-library/jest-dom/vitest";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { TestProviders } from "@/test/test-providers";
import {
  mergeActiveRows,
  mergeViewPricing,
  toFeeRule,
  toViewPricing,
} from "@/lib/viewPricing";
import { otherRoutes, priceHeadline } from "@/lib/collection-routes";
import { mapHeroRows } from "@/hooks/queries/useHeroPopularTests";
import { toUniversalTest } from "@/components/sections/HeroPopularTests";
import {
  UniversalTestCard,
  UniversalTestDetailModal,
} from "@/components/cards/UniversalTestCard";
import { TestProviderPriceTable } from "@/components/compare/TestProviderPriceTable";
import { GroupedTestsTable } from "@/components/compare/GroupedTestsTable";
import ProviderTestDetailModal from "@/components/providers/ProviderTestDetailModal";
import ProviderTestDetailTemplate from "@/components/templates/ProviderTestDetailTemplate";
import { getProviderConfig } from "@/constants/providerTestPageConfig";
import fixture from "./fixtures/collection-routes.json";

vi.mock("@/lib/router-compat", () => ({
  Link: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  useNavigate: () => () => {},
  useLocation: () => ({ pathname: "/", search: "" }),
}));

const rules = fixture.rules.flatMap((rule) => toFeeRule(rule) ?? []);
const clinicRow = {
  clinic_visit_available: true,
  home_kit_available: false,
  sample_type: "venous",
  price_checked_at: "2026-10-20T06:00:00Z",
};

// Full blood count rows as unified_provider_tests returns them.
const pricing = new Map(
  [
    toViewPricing(
      {
        ...clinicRow,
        id: "md",
        provider_id: "medical-diagnosis",
        price: 39,
        total_expected_cost: 63,
      },
      undefined,
      rules,
    ),
    toViewPricing(
      {
        ...clinicRow,
        id: "cl",
        provider_id: "clinilabs",
        price: 50,
        total_expected_cost: 80,
      },
      undefined,
      rules,
    ),
    toViewPricing(
      {
        ...clinicRow,
        id: "mc",
        provider_id: "medichecks",
        price: 59,
        total_expected_cost: 59,
      },
      { id: "mc", home_phlebotomy_cost: 59 },
      rules,
    ),
  ].map((p) => [p.id, p]),
);

// provider_tests metadata rows carrying stale raw price fields that must lose.
const rawRows = [
  {
    id: "md",
    provider_id: "medical-diagnosis",
    test_name: "Hematology Profile",
    price: 39,
    total_expected_cost: 60,
  },
  {
    id: "cl",
    provider_id: "clinilabs",
    test_name: "Full Blood Count",
    price: 50,
    total_expected_cost: 50,
  },
  {
    id: "mc",
    provider_id: "medichecks",
    test_name: "Full Blood Count (FBC)",
    price: 59,
    total_expected_cost: 94,
  },
];

describe("view pricing merge", () => {
  it("takes totals and routes from the view and the rules, not stale totals", () => {
    const merged = mergeActiveRows(rawRows, pricing);
    expect(merged.map((r) => r.total_expected_cost)).toEqual([63, 80, 59]);
    expect(
      merged.map((r) => [
        priceHeadline(r).text,
        ...otherRoutes(r).map((offer) => offer.total),
      ]),
    ).toEqual([["£63.00"], ["From £80.00"], ["£59.00", 94, 118]]);
  });

  it("drops rows the view does not list from active lists", () => {
    const rows = [
      ...rawRows,
      {
        id: "gone",
        provider_id: "x",
        test_name: "Old",
        price: 10,
        total_expected_cost: 99,
      },
    ];
    expect(mergeActiveRows(rows, pricing).map((r) => r.id)).toEqual([
      "md",
      "cl",
      "mc",
    ]);
  });

  it("a row missing from the view keeps its bare price and claims no route", () => {
    const row = mergeViewPricing(
      {
        id: "gone",
        price: 42,
        total_expected_cost: 99,
        collection_fee_amount: 21,
      },
      undefined,
    );
    expect(row.price).toBe(42);
    expect(row.total_expected_cost).toBeNull();
    expect(row.collection_fee_amount).toBeNull();
    expect(priceHeadline(row)).toMatchObject({
      text: "£42.00",
      note: "Collection fee not stated",
    });
  });
});

const heroTest = (id: string) => {
  const [test] = mapHeroRows(
    mergeActiveRows(
      rawRows.filter((row) => row.id === id),
      pricing,
    ),
  );
  return toUniversalTest(test);
};

describe("cards", () => {
  it("name the route beside the price at rest and in detail", () => {
    render(<UniversalTestCard test={heroTest("md")} />, {
      wrapper: TestProviders,
    });
    expect(screen.getByTestId("price-route")).toHaveTextContent("Clinic visit");
    const prices = within(screen.getByTestId("card-prices"));
    expect(prices.getByText("£63.00")).toBeInTheDocument();
    expect(prices.getByText("Clinic blood draw")).toBeInTheDocument();
    expect(prices.getByText("£39 test + £24 clinic visit")).toBeInTheDocument();
    expect(screen.queryByText(/£60/)).toBeNull();
  });

  it("show every route's own price and what the headline leaves out", () => {
    render(<UniversalTestCard test={heroTest("mc")} />, {
      wrapper: TestProviders,
    });
    const text = screen.getByTestId("card-prices").textContent ?? "";
    expect(text).toContain("£59.00Arrange your own blood draw");
    expect(text).toContain("£94.00Clinic blood draw");
    expect(text).toContain("£118.00Nurse home visit");
    expect(text).toContain("Blood draw not included");
    expect(text).not.toMatch(/free|£0\b/i);
  });

  it("say so when the routes are not known", () => {
    render(
      <UniversalTestCard
        test={{ ...heroTest("md"), collection_routes: null }}
      />,
      { wrapper: TestProviders },
    );
    const text = screen.getByTestId("card-prices").textContent ?? "";
    expect(text).toContain("£39.00Collection not stated");
    expect(text).toContain("Collection fee not stated");
  });
});

describe("pop-ups", () => {
  it.each([
    [
      "the card's own",
      <UniversalTestDetailModal
        key="card"
        test={heroTest("mc")}
        onClose={() => {}}
      />,
    ],
    [
      "the homepage",
      <ProviderTestDetailModal
        key="home"
        open
        onOpenChange={() => {}}
        providerName="Medichecks"
        test={heroTest("mc")}
      />,
    ],
  ])("%s pop-up lists every route with its own price", (_name, modal) => {
    render(modal, { wrapper: TestProviders });
    const text = screen.getByRole("dialog").textContent ?? "";
    for (const words of [
      "£59.00",
      "Arrange your own blood draw",
      "Blood draw not included",
      "£94.00",
      "Clinic blood draw",
      "£118.00",
      "Nurse home visit",
    ])
      expect(text).toContain(words);
  });
});

const priceRows = mergeActiveRows(rawRows, pricing);

describe("the test page", () => {
  it("shows the route's price, and an old price as the test's alone", async () => {
    const providerConfig = getProviderConfig("clinilabs");
    if (!providerConfig) throw new Error("Clinilabs has no page settings");
    render(
      <ProviderTestDetailTemplate
        test={{
          ...priceRows[1],
          description: "",
          category: "Full blood count",
          original_price: 60,
          url: "https://example.com/full-blood-count",
        }}
        providerConfig={providerConfig}
        isLoading={false}
        testId="cl"
      />,
      { wrapper: TestProviders },
    );
    const booking = screen.getByText("From £80.00", { selector: ".text-3xl" })
      .parentElement as HTMLElement;
    expect(booking.textContent).toBe(
      "From £80.00Clinic blood draw£50 test + clinic visit from £30Test price £50.00, was £60.00",
    );
    expect(
      screen.getByText("Ways to give your sample").parentElement?.parentElement,
    ).toHaveTextContent("Clinic blood drawFrom £80.00");
  });
});

describe("price tables", () => {
  it("the test page table never calls a price without the blood draw the lowest", () => {
    render(
      <TestProviderPriceTable
        testName="Full blood count"
        providers={priceRows.map((t) => ({
          id: t.id,
          providerId: t.provider_id,
          providerName: t.provider_id,
          price: t.price,
          collection_routes: t.collection_routes,
          turnaroundTime: "2 days",
        }))}
      />,
      { wrapper: TestProviders },
    );
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringMatching(
        /£59\.00Arrange your own blood draw.*£94\.00 Clinic/,
      ),
      expect.stringMatching(/£63\.00Clinic blood draw.*Lowest price with/),
      expect.stringMatching(/From £80\.00Clinic blood draw/),
    ]);
    expect(rows[0].textContent).not.toContain("Lowest price");
  });

  it("the grouped table names the route on every row", () => {
    render(
      <GroupedTestsTable
        tests={priceRows.map((t) => ({
          id: t.id,
          testName: "Full blood count",
          provider: t.provider_id,
          price: t.price,
          collection_routes: t.collection_routes,
          homeKitAvailable: false,
          clinicVisitAvailable: true,
          gpReviewIncluded: false,
        }))}
      />,
      { wrapper: TestProviders },
    );
    expect(
      screen.getByRole("button", { name: /Full blood count/ }),
    ).toHaveTextContent(
      "£59.00-£80.00Lowest is for: Arrange your own blood draw",
    );
    fireEvent.click(screen.getByRole("button", { name: "Expand all" }));
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringMatching(
        /£59\.00Arrange your own blood drawBlood draw not included£94\.00 Clinic blood draw£118\.00 Nurse home visit/,
      ),
      expect.stringMatching(
        /Lowest price with collection.*£63\.00Clinic blood draw£39 test \+ £24 clinic visit/,
      ),
      expect.stringMatching(
        /From £80\.00Clinic blood draw£50 test \+ clinic visit from £30/,
      ),
    ]);
    expect(rows[0]).not.toHaveTextContent("Lowest price");
  });
});
