import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { GroupedTestsTable } from "@/components/compare/GroupedTestsTable";
import { TestProviderPriceTable } from "@/components/compare/TestProviderPriceTable";
import type { ProviderTestRow } from "@/hooks/queries/useProvidersByTestType";
import { TestProviders } from "@/test/test-providers";

vi.mock("@/lib/router-compat", () => ({
  Link: ({ children, to }: { children?: ReactNode; to?: string }) => (
    <a href={to}>{children}</a>
  ),
}));

const row = (over: Partial<ProviderTestRow>): ProviderTestRow => ({
  id: "a",
  testName: "Thyroid Function",
  provider: "clinilabs",
  price: 50,
  collection_routes: null,
  homeKitAvailable: false,
  clinicVisitAvailable: false,
  ...over,
});
const grouped = (tests: ProviderTestRow[]) => {
  render(<GroupedTestsTable tests={tests} />, { wrapper: TestProviders });
  return screen
    .getAllByRole("button", { expanded: false })
    .filter((element) => element.tagName === "TR");
};

describe("a group of tests", () => {
  it("shows the fewest and the most biomarkers, never an average", () => {
    const [group] = grouped([
      row({ id: "a", biomarkerCount: 3 }),
      row({ id: "b", provider: "randox", biomarkerCount: 10 }),
    ]);
    expect(group!.textContent).toContain("3 to 10");
    // The average of 3 and 10, which neither provider states.
    expect(group!.textContent).not.toMatch(/\b7\b/);
  });

  it("does not give one figure to counts in different words", () => {
    const [group] = grouped([
      row({ id: "a", biomarkerCount: 3 }),
      row({
        id: "b",
        provider: "randox",
        biomarkerCount: 150,
        countLabel: "Up to 150 biomarkers",
      }),
    ]);
    expect(group!.textContent).toContain("Varies by provider");
    expect(group!.textContent).not.toContain("150");
  });

  it("counts providers, not tests", () => {
    const [group] = grouped([
      row({ id: "a" }),
      row({ id: "b" }),
      row({ id: "c", provider: "randox" }),
    ]);
    expect(group!.textContent).toContain("3 tests from 2 providers");
    expect(group!.textContent).toMatch(/2providers/);
  });

  it("puts a group with no price last, whichever way the prices run", () => {
    grouped([
      row({ id: "a", testName: "Unpriced", price: null }),
      row({ id: "b", testName: "Dear", price: 90 }),
      row({ id: "c", testName: "Cheap", price: 20 }),
    ]);
    const order = () =>
      screen
        .getAllByRole("button", { expanded: false })
        .flatMap((r) => /Unpriced|Dear|Cheap/.exec(r.textContent ?? "") ?? []);
    const sort = screen.getByRole("button", { name: /Price Range/ });
    fireEvent.click(sort);
    expect(order()).toEqual(["Cheap", "Dear", "Unpriced"]);
    expect(
      screen
        .getByRole("columnheader", { name: /Price Range/ })
        .getAttribute("aria-sort"),
    ).toBe("ascending");
    fireEvent.click(sort);
    expect(order()).toEqual(["Dear", "Cheap", "Unpriced"]);
  });

  it("names the ways to give a sample in words", () => {
    const [group] = grouped([row({ homeKitAvailable: true })]);
    fireEvent.click(group!);
    expect(screen.getByText("Home kit")).toBeTruthy();
    expect(screen.queryByText("Clinic visit")).toBeNull();
  });
});

describe("the price table on a test page", () => {
  it("tells two tests of one provider apart and links each to its page", () => {
    const option = (id: string, listedName: string, price: number) => ({
      id,
      providerId: "goodbody-clinic",
      providerName: "Goodbody Clinic",
      listedName,
      price,
      collection_routes: [],
      turnaroundTime: "Not stated",
      url: `https://goodbodyclinic.com/products/${id}`,
      url_verified: true,
    });
    render(
      <TestProviderPriceTable
        testName="Allergy Test"
        providers={[
          option("one", "Essential Allergy Test", 90),
          option("two", "Complete Allergy Blood Test", 190),
        ]}
      />,
      { wrapper: TestProviders },
    );
    expect(screen.getByText("2 tests from 1 UK provider")).toBeTruthy();
    const table = within(screen.getByRole("table"));
    expect(
      table.getByRole("link", { name: "Complete Allergy Blood Test" }),
    ).toBeTruthy();
    // The booking link names its own test to the provider.
    const booking = table
      .getAllByRole("link", { name: /Book/ })
      .map((link) =>
        new URL(link.getAttribute("href")!).searchParams.get("utm_content"),
      );
    expect(booking).toEqual([
      "Essential Allergy Test",
      "Complete Allergy Blood Test",
    ]);
    // Nor is a click counted for another row's test.
    expect(
      table
        .getAllByRole("link", { name: /Book/ })
        .map((link) => link.dataset.affiliateTestId),
    ).toEqual(["one", "two"]);
  });
});
