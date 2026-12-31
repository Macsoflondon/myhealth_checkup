import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/router-compat", () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}));

import { GroupedTestsTable } from "@/components/compare/GroupedTestsTable";
import {
  TestProviderPriceTable,
  type ProviderTestOption,
} from "@/components/compare/TestProviderPriceTable";
import type { RouteOffer } from "@/lib/collection-routes";
import { TestProviders } from "@/test/test-providers";

const kit = (total: number): RouteOffer[] => [
  {
    route: "home_kit",
    label: "At-home finger-prick kit",
    cost: "included",
    fee: 0,
    total,
  },
];

const option = (
  id: string,
  providerId: string,
  price: number,
): ProviderTestOption => ({
  id,
  providerId,
  providerName: providerId,
  price,
  collection_routes: kit(price),
  turnaroundTime: "2 days",
  url: `https://provider.example/${id}`,
  url_verified: null,
});

describe("a sold-out test in the price table on a test page", () => {
  const providers = [
    option("cheap", "clinilabs", 20),
    option("dear", "randox", 60),
  ];
  const rows = () =>
    within(screen.getByRole("table"))
      .getAllByRole("row")
      .slice(1)
      .map((row) => row as HTMLElement);

  it("marks the cheapest test on sale as the lowest price", () => {
    render(
      <TestProviders>
        <TestProviderPriceTable testName="Thyroid" providers={providers} />
      </TestProviders>,
    );
    const [first] = rows();
    expect(first.textContent).toContain("clinilabs");
    expect(first.textContent).toContain("Lowest price with collection");
    expect(within(first).getByRole("link", { name: /Book Now/ })).toBeTruthy();
  });

  it("moves a sold-out test last, gives it no booking link and no lowest-price mark", () => {
    render(
      <TestProviders soldOut={["cheap"]}>
        <TestProviderPriceTable testName="Thyroid" providers={providers} />
      </TestProviders>,
    );
    const [first, last] = rows();
    expect(first.textContent).toContain("randox");
    expect(first.textContent).toContain("Lowest price with collection");
    expect(last.textContent).toContain("clinilabs");
    expect(last.textContent).not.toContain("Lowest price with collection");
    expect(within(last).getByTestId("sold-out-notice")).toHaveTextContent(
      "Sold out at the provider",
    );
    expect(within(last).queryByRole("link", { name: /Book/ })).toBeNull();
    expect(last.textContent).not.toMatch(/commission/i);
  });

  it("names no lowest price when every test is sold out", () => {
    render(
      <TestProviders soldOut={["cheap", "dear"]}>
        <TestProviderPriceTable testName="Thyroid" providers={providers} />
      </TestProviders>,
    );
    expect(document.body.textContent).not.toContain(
      "Lowest price with collection",
    );
    expect(screen.queryAllByRole("link", { name: /Book/ })).toEqual([]);
  });
});

describe("a sold-out test in the grouped table on a category page", () => {
  const row = (id: string, provider: string, price: number) => ({
    id,
    testName: "Amylase",
    provider,
    price,
    collection_routes: kit(price),
    homeKitAvailable: true,
    clinicVisitAvailable: false,
    gpReviewIncluded: false,
    url: `https://provider.example/${id}`,
  });
  const tests = [row("cheap", "clinilabs", 20), row("dear", "randox", 60)];

  it("takes the group's lowest price from the tests on sale", () => {
    render(
      <TestProviders soldOut={["cheap"]}>
        <GroupedTestsTable tests={tests} />
      </TestProviders>,
    );
    // Collapsed, the table shows one line for the group.
    const group = document.body.textContent ?? "";
    expect(group).toContain("£60.00");
    expect(group).not.toContain("£20.00");
  });

  it("gives the sold-out row no order link and no lowest-price mark", () => {
    const { getByRole } = render(
      <TestProviders soldOut={["cheap"]}>
        <GroupedTestsTable tests={tests} />
      </TestProviders>,
    );
    getByRole("button", { name: "Expand all" }).click();
    return screen.findAllByRole("link", { name: "Order" }).then((orders) => {
      expect(orders).toHaveLength(1);
      expect(orders[0]).toHaveAttribute(
        "href",
        "https://provider.example/dear",
      );
      expect(screen.getAllByTestId("sold-out-notice")).toHaveLength(1);
      const soldOutRow = screen
        .getByTestId("sold-out-notice")
        .closest("tr") as HTMLElement;
      expect(soldOutRow.textContent).not.toContain(
        "Lowest price with collection",
      );
    });
  });

  it("says a group is sold out when every provider's test is", () => {
    render(
      <TestProviders soldOut={["cheap", "dear"]}>
        <GroupedTestsTable tests={tests} />
      </TestProviders>,
    );
    const group = document.body.textContent ?? "";
    expect(group).toContain("Sold out at the provider");
    expect(group).not.toContain("Price not stated");
  });
});
