import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const search = vi.hoisted(() => ({
  answer: {} as Record<string, unknown>,
  refetch: vi.fn(),
  address: "q=ferritin",
  go: vi.fn(),
}));
vi.mock("@/lib/router-compat", () => ({
  useSearchParams: () => [new URLSearchParams(search.address), search.go],
}));
vi.mock("@/hooks/queries/useTestsQuery", () => ({
  useSearchTestsQuery: () => ({ refetch: search.refetch, ...search.answer }),
}));
vi.mock("@/hooks/queries/useActiveTestCount", () => ({
  useActiveTestCount: () => ({ data: 765 }),
}));
vi.mock("@/hooks/queries/useSoldOutTests", () => ({
  useSoldOutTests: () => ({ isSoldOut: (id: string) => id === "sold" }),
}));
vi.mock("@/components/cards/UniversalTestCard", () => ({
  // The card reads more of its own. Its name is all this test needs.
  UniversalTestCard: ({ test }: { test: { test_name?: string } }) => (
    <article>{test.test_name}</article>
  ),
}));

import IntelligentSearch from "@/components/search/IntelligentSearch";

describe("a search on the search page", () => {
  it("that could not run says so, and offers another try", () => {
    search.answer = { data: undefined, isFetching: false, isError: true };
    render(<IntelligentSearch />);
    expect(screen.queryByText("No matches found")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain(
      "We could not search the tests just now.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(search.refetch).toHaveBeenCalledOnce();
  });

  // A second read of the same search that fails leaves the first answer in
  // place: those tests still match, so the page keeps them.
  it("keeps the tests it found when a later read of the same search fails", () => {
    search.answer = {
      data: [
        {
          id: "11111111-1111-4111-8111-111111111111",
          provider_id: "medichecks",
          test_name: "Ferritin Blood Test",
          price: 39,
        },
      ],
      isFetching: false,
      isError: true,
    };
    render(<IntelligentSearch />);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("No matches found")).toBeNull();
    expect(screen.getAllByText(/Ferritin Blood Test/).length).toBeGreaterThan(
      0,
    );
  });

  it("puts the tests under the reason each was found, and drops it for a price order", () => {
    const row = (id: string, price: number, search_match: string) => ({
      id,
      provider_id: "medichecks",
      test_name: id,
      price,
      search_match,
    });
    search.answer = {
      data: [
        row("sold", 10, "name"),
        row("named", 39, "name"),
        row("panel", 20, "measures"),
        row("other", 5, "mentions"),
      ],
      isFetching: false,
      isError: false,
    };
    render(<IntelligentSearch />);
    const cards = () =>
      screen.getAllByRole("article").map((card) => card.textContent);
    expect(cards()).toEqual(["named", "sold", "panel", "other"]);
    expect(
      screen
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual([
      "Tests with “ferritin” in the name",
      "Tests that list “ferritin” among what they measure",
      "Tests with “ferritin” in the description or category",
    ]);
    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "price-low" },
    });
    expect(cards()).toEqual(["other", "panel", "named", "sold"]);
    expect(screen.queryAllByRole("heading", { level: 3 })).toEqual([]);
  });

  it("can start from a popular search with the keyboard", () => {
    search.answer = { data: undefined, isFetching: false, isError: false };
    search.address = "";
    render(<IntelligentSearch />);
    // A button, so Tab reaches it and Enter presses it.
    fireEvent.click(screen.getByRole("button", { name: "Vitamin D" }));
    expect(String(search.go.mock.lastCall?.[0])).toBe("q=Vitamin+D");
    search.address = "q=ferritin";
  });

  it("that found nothing says that", () => {
    search.answer = { data: [], isFetching: false, isError: false };
    render(<IntelligentSearch />);
    expect(screen.getByText("No matches found")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
