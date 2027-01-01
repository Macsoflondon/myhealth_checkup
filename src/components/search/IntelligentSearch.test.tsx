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
