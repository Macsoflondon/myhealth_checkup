/** Search, Export and Promotion say what went wrong, not one fixed guess. */
import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";
import { renderControl } from "@/test/render-control";

const run = vi.hoisted(() => ({
  adminSearch: vi.fn(),
  adminExport: vi.fn(),
  runPromotion: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/admin/control-data.functions", () => ({
  adminSearch: run.adminSearch,
  adminExport: run.adminExport,
}));
vi.mock("@/lib/admin/promotion.functions", () => ({
  runPromotion: run.runPromotion,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: queryStub(() => ({ data: [], error: null })).from },
}));
vi.mock(
  "@/lib/router-compat",
  async () => (await import("@/test/render-control")).routerStub,
);

import { PromotionRuns } from "../promotion-runs";
import ExportSection from "./ExportSection";
import SearchSection from "./SearchSection";

beforeEach(() => {
  for (const fn of Object.values(run)) fn.mockReset();
});

const search = () => {
  renderControl(<SearchSection />);
  fireEvent.change(screen.getByLabelText(/Search tests/), {
    target: { value: "thyroid" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
};

const CASES = [
  ["The database could not be read. Try again.", /database could not be read/],
  ["Unauthorized: Invalid token", /Sign in again with your two-step code/],
  ["Failed to fetch", /could not be reached. Check your connection/],
] as const;

describe.each(CASES)("when the server says %s", (message, shown) => {
  const isSignIn = message.startsWith("Unauthorized");
  const check = async () => {
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(shown);
    expect(/[Ss]ign in/.test(alert.textContent ?? "")).toBe(isSignIn);
  };

  it("the search says it", async () => {
    run.adminSearch.mockRejectedValue(new Error(message));
    search();
    await check();
  });

  it("the export says it", async () => {
    run.adminExport.mockRejectedValue(new Error(message));
    renderControl(<ExportSection />);
    fireEvent.click(screen.getAllByRole("button", { name: /as CSV/ })[0]!);
    await check();
  });

  it("the promotion job says it", async () => {
    run.runPromotion.mockRejectedValue(new Error(message));
    renderControl(<PromotionRuns />);
    fireEvent.click(screen.getByRole("button", { name: "Link tests now" }));
    fireEvent.click(screen.getByRole("button", { name: "Link tests" }));
    await check();
  });
});

it("the search button keeps a name while it runs", async () => {
  run.adminSearch.mockReturnValue(new Promise(() => {}));
  search();
  expect(await screen.findByRole("button", { name: "Searching" })).toBeTruthy();
});
