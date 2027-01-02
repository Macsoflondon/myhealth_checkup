import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { CompareTestData } from "@/types";
import type { RouteOffer } from "@/lib/collection-routes";
import { ProviderComparisonTable } from "../ProviderComparisonTable";
import { TestProviders } from "@/test/test-providers";

const route = (
  key: RouteOffer["route"],
  label: string,
  fee: number,
  total: number,
): RouteOffer => ({
  route: key,
  label,
  cost: fee > 0 ? "added" : "included",
  fee,
  total,
});

const make = (over: Partial<CompareTestData>): CompareTestData => ({
  id: "x",
  name: "Test",
  provider: "Provider",
  price: 100,
  category: "general-health",
  description: "",
  available: true,
  features: { turnaround: "2 days", collection: "Finger-prick" },
  providerLogo: "",
  collection_routes: [
    route("home_kit", "At-home finger-prick kit", 0, over.price ?? 100),
  ],
  ...over,
});

const tests: CompareTestData[] = [
  make({
    id: "a",
    provider: "Alpha",
    name: "Alpha panel (12 Biomarkers)",
    price: 150,
    biomarkerCount: 12,
    features: { turnaround: "5 days", collection: "Finger-prick" },
  }),
  make({
    id: "b",
    provider: "Bravo",
    name: "Bravo panel",
    // £60 + £35 collection = £95 all-in: cheapest list price, not cheapest total.
    price: 60,
    collection_routes: [
      route("clinic", "Clinic blood draw", 35, 95),
      route("home_visit", "Nurse home visit", 59, 119),
    ],
    biomarkerCount: 40,
    features: { turnaround: "3 days", collection: "Venous" },
  }),
  make({
    id: "c",
    provider: "Charlie",
    name: "Charlie panel",
    price: 80,
    biomarkerCount: 25,
    features: { turnaround: "1 day", collection: "Finger-prick" },
  }),
  make({
    id: "d",
    provider: "Delta",
    name: "Delta panel",
    price: 10,
    available: false,
    biomarkerCount: 99,
  }),
];

const providerOrder = (): string[] =>
  screen
    .getAllByRole("rowheader")
    .map((cell) => cell.textContent?.match(/Alpha|Bravo|Charlie|Delta/)?.[0])
    .filter((name): name is string => Boolean(name));

describe("ProviderComparisonTable", () => {
  it("orders rows by the lowest price shown by default, not-offered last", () => {
    render(<ProviderComparisonTable tests={tests} />, {
      wrapper: TestProviders,
    });
    expect(providerOrder()).toEqual(["Charlie", "Bravo", "Alpha", "Delta"]);
    const pressed = screen.getByRole("button", { name: "Lowest price" });
    expect(pressed.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText(/Sorted by lowest price\./)).toBeTruthy();
  });

  it("reorders by biomarker count, highest first, when Biomarkers is clicked", () => {
    render(<ProviderComparisonTable tests={tests} />, {
      wrapper: TestProviders,
    });
    fireEvent.click(screen.getByRole("button", { name: "Biomarkers" }));
    expect(providerOrder()).toEqual(["Bravo", "Charlie", "Alpha", "Delta"]);
    expect(screen.getByText(/Sorted by biomarker count\./)).toBeTruthy();
  });

  it("sorts by fastest results and by sample method", () => {
    render(<ProviderComparisonTable tests={tests} />, {
      wrapper: TestProviders,
    });
    fireEvent.click(screen.getByRole("button", { name: "Fastest results" }));
    expect(providerOrder()).toEqual(["Charlie", "Bravo", "Alpha", "Delta"]);
    fireEvent.click(screen.getByRole("button", { name: "Sample method" }));
    // "At-home kit" before "Venous draw", ties broken by all-in cost.
    expect(providerOrder()).toEqual(["Charlie", "Alpha", "Bravo", "Delta"]);
  });

  it("shows every chosen test, two of one provider included", () => {
    render(
      <ProviderComparisonTable
        tests={[
          ...tests,
          make({
            id: "e",
            provider: "Alpha",
            name: "Second Alpha test",
            price: 300,
            url: "https://provider.example/e",
          }),
        ]}
      />,
      { wrapper: TestProviders },
    );
    expect(screen.getAllByRole("rowheader")).toHaveLength(5);
    expect(screen.getByText("Alpha panel")).toBeTruthy();
    expect(screen.getByText("Second Alpha test")).toBeTruthy();
    // Two links for one provider say which test each books.
    expect(
      screen.getByRole("link", { name: /Second Alpha test with Alpha/ }),
    ).toBeTruthy();
  });

  it("shows one row per test, no placeholders, and marks unavailable tests", () => {
    render(<ProviderComparisonTable tests={tests} />, {
      wrapper: TestProviders,
    });
    expect(screen.getAllByRole("rowheader")).toHaveLength(4);
    expect(screen.queryByText("Select a test")).toBeNull();
    expect(screen.queryByText("Add test")).toBeNull();
    expect(screen.getByText("Alpha panel")).toBeTruthy();
    const delta = screen.getByText("Delta").closest("tr");
    expect(delta).not.toBeNull();
    expect(within(delta as HTMLElement).getByText("Not offered")).toBeTruthy();
    const bravo = screen.getByText("Bravo").closest("tr") as HTMLElement;
    expect(within(bravo).getByText("£95.00")).toBeTruthy();
    expect(within(bravo).getByText("£60.00")).toBeTruthy();
  });

  it("puts a sold-out test after every test on sale and gives it no booking link", () => {
    render(
      <TestProviders soldOut={["c"]}>
        <ProviderComparisonTable tests={tests} />
      </TestProviders>,
    );
    // Charlie is the cheapest test on offer. Sold out, it no longer leads
    // the order: it joins Delta, which is not offered, below the two on sale.
    expect(providerOrder()).toEqual(["Bravo", "Alpha", "Delta", "Charlie"]);
    const charlie = screen.getByText("Charlie").closest("tr") as HTMLElement;
    expect(within(charlie).getByTestId("sold-out-notice").textContent).toBe(
      "Sold out at the provider",
    );
    expect(
      within(charlie).queryByRole("link", { name: /Book now/ }),
    ).toBeNull();
    const bravo = screen.getByText("Bravo").closest("tr") as HTMLElement;
    expect(within(bravo).queryByTestId("sold-out-notice")).toBeNull();
  });

  it("does not put a time in weeks before a time in days", () => {
    const row = (id: string, turnaround: string) =>
      make({ id, provider: id, features: { turnaround, collection: "" } });
    render(
      <ProviderComparisonTable
        tests={[row("Alpha", "3-4 weeks"), row("Bravo", "5 working days")]}
      />,
      { wrapper: TestProviders },
    );
    fireEvent.click(screen.getByRole("button", { name: "Fastest results" }));
    expect(providerOrder()).toEqual(["Bravo", "Alpha"]);
  });

  it("says which test a booking link is for, for the click record", () => {
    render(
      <ProviderComparisonTable
        tests={[make({ id: "t-9", url: "https://provider.example/t" })]}
      />,
      { wrapper: TestProviders },
    );
    const link = screen.getByRole("link", { name: /Book now/ });
    expect(link.dataset.affiliateTestId).toBe("t-9");
    // An address that is no listed provider's is never marked as paid.
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });
});
