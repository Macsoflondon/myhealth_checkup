import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const search = vi.hoisted(() => ({
  answer: {} as Record<string, unknown>,
  refetch: vi.fn(),
}));
vi.mock("@/lib/router-compat", () => ({
  useSearchParams: () => [new URLSearchParams("q=ferritin"), vi.fn()],
}));
vi.mock("@/hooks/queries/useTestsQuery", () => ({
  useSearchTestsQuery: () => ({ refetch: search.refetch, ...search.answer }),
}));
vi.mock("@/hooks/queries/useActiveTestCount", () => ({
  useActiveTestCount: () => ({ data: 765 }),
}));

import IntelligentSearch from "@/components/search/IntelligentSearch";

describe("a search on the search page", () => {
  it("that could not run says so, and offers another try", () => {
    search.answer = { data: undefined, isFetching: false, isError: true };
    render(<IntelligentSearch />);
    expect(screen.queryByText("No matches found")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain(
      "We could not search our tests",
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(search.refetch).toHaveBeenCalledOnce();
  });

  it("that found nothing says that", () => {
    search.answer = { data: [], isFetching: false, isError: false };
    render(<IntelligentSearch />);
    expect(screen.getByText("No matches found")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
