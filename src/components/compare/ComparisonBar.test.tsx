import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { navigate, rows, fail } = vi.hoisted(() => ({
  navigate: vi.fn(),
  rows: { current: [] as unknown[] },
  fail: { current: false },
}));
vi.mock("@/lib/router-compat", () => ({
  useNavigate: () => navigate,
  useLocation: () => ({ pathname: "/tests/thyroid" }),
}));
vi.mock("@/lib/viewPricing", () => ({
  viewPricingQueryOptions: (ids: string[]) => ({
    queryKey: ["view-pricing", ids.join(",")],
    queryFn: async () => {
      if (fail.current) throw new Error("down");
      return rows.current;
    },
  }),
}));

import { UniversalTestCard } from "@/components/cards/UniversalTestCard";
import { compareStore } from "@/stores/compareStore";
import { TestProviders } from "@/test/test-providers";
import type { CompareTestData } from "@/types";
import { GlobalComparisonBar } from "./GlobalComparisonBar";

const test = (id: string): CompareTestData => ({
  id,
  name: `Test ${id}`,
  provider: "Medichecks",
  // Weeks old: the tray must not print it.
  price: 11,
  category: "",
  description: "",
  available: true,
  providerLogo: "",
  features: { turnaround: "", collection: "" },
  collection_routes: null,
});
const row = (id: string, price: number) => ({
  id,
  price,
  collection_routes: [],
});
const names = () =>
  screen
    .getAllByRole("button", { name: /^Remove Test/ })
    .map((b) => b.getAttribute("aria-label"));

beforeEach(() => {
  navigate.mockClear();
  fail.current = false;
  rows.current = [row("a", 49), row("b", 59), row("c", 69)];
  compareStore.set(["a", "b", "c"].map(test));
});
afterEach(cleanup);
const open = async () => {
  render(<GlobalComparisonBar />, { wrapper: TestProviders });
  await screen.findByRole("region", { name: "Comparison tray" });
};

describe("the comparison tray", () => {
  it("compares in the order the visitor dragged the tests into", async () => {
    await open();
    const pill = (name: string) =>
      screen.getByText(name).closest("[draggable]") as HTMLElement;
    const transfer = {
      setData: () => undefined,
      effectAllowed: "",
      dropEffect: "",
    };
    const drag = (type: "dragStart" | "drop", target: HTMLElement) => {
      const event = createEvent[type](target, { dataTransfer: transfer });
      fireEvent(target, event);
    };
    drag("dragStart", pill("Test c"));
    drag("drop", pill("Test a"));
    expect(names()).toEqual([
      "Remove Test c",
      "Remove Test a",
      "Remove Test b",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Compare Now" }));
    expect(decodeURIComponent(navigate.mock.calls[0][0])).toBe(
      "/compare/results?ids=c,a,b",
    );
  });

  it("cannot be reached while the home page keeps it out of sight", async () => {
    const anchor = document.createElement("div");
    anchor.id = "comparison-anchor";
    document.body.append(anchor);
    await open();
    const tray = () => screen.getByLabelText("Comparison tray");
    expect(tray()).toHaveAttribute("inert");
    cleanup();
    anchor.remove();
    await open();
    expect(tray()).not.toHaveAttribute("inert");
  });

  it("can be put in order from the keyboard", async () => {
    await open();
    fireEvent.keyDown(screen.getByRole("button", { name: /^Move Test a/ }), {
      key: "ArrowRight",
    });
    expect(compareStore.getAll().map((t) => t.id)).toEqual(["b", "a", "c"]);
    // The first cannot go further left.
    fireEvent.keyDown(screen.getByRole("button", { name: /^Move Test b/ }), {
      key: "ArrowLeft",
    });
    expect(compareStore.getAll().map((t) => t.id)).toEqual(["b", "a", "c"]);
  });

  it("prints the price it reads now, never the kept one", async () => {
    rows.current = [row("a", 49), row("b", 59)];
    await open();
    expect(screen.queryByText("£11.00")).toBeNull();
    expect(await screen.findByText("£49.00")).toBeInTheDocument();
    expect(screen.getByText("No longer listed")).toBeInTheDocument();
    expect(screen.queryByText("£11.00")).toBeNull();
  });

  it("says so when the prices do not load", async () => {
    fail.current = true;
    await open();
    await waitFor(() =>
      expect(screen.getAllByText("Price not loaded")).toHaveLength(3),
    );
    expect(screen.queryByText("£11.00")).toBeNull();
  });

  it("tells the visitor when it is full, there and on the cards", async () => {
    compareStore.set(["a", "b", "c", "d", "e"].map(test));
    await open();
    expect(
      screen.getByText("You can compare 5 tests. Remove one to add another."),
    ).toBeInTheDocument();
    render(
      <UniversalTestCard
        test={{
          id: "f",
          provider_id: "medichecks",
          test_name: "Sixth",
          collection_routes: null,
        }}
      />,
      { wrapper: TestProviders },
    );
    const button = screen.getByRole("button", { name: /^Compare full/ });
    expect(button).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(button);
    expect(compareStore.getAll()).toHaveLength(5);
  });
});
