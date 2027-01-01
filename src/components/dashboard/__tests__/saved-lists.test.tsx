import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SavedTestNow } from "@/lib/saved-tests";

/**
 * The member dashboard's three saved lists. A saved test keeps the price of
 * the day it was saved, so the price shown is the one the listing gives now.
 * A read that failed says so: it is not an empty list.
 */
const state = vi.hoisted(() => ({
  tab: "favorites",
  data: {} as Record<string, unknown>,
}));
vi.mock("@/hooks/queries/useDashboardData", () => ({
  useDashboardData: () => state.data,
}));
vi.mock("@/lib/router-compat", () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
  useNavigate: () => vi.fn(),
  useSearchParams: () => [new URLSearchParams(`tab=${state.tab}`), vi.fn()],
}));
vi.mock("../StageOneHealthRecords", () => ({
  StageOneHealthRecords: () => null,
}));
vi.mock("../ProfileSettings", () => ({ default: () => null }));
vi.mock("@/components/providers/ProviderLogo", () => ({
  ProviderLogo: () => null,
}));

const stock = vi.hoisted(() => ({ soldOut: [] as string[] }));
vi.mock("@/hooks/queries/useSoldOutTests", () => ({
  useSoldOutTests: () => ({
    isSoldOut: (id: string) => stock.soldOut.includes(id),
  }),
}));

import { HealthDataHub } from "../HealthDataHub";

const TEST_ID = "11111111-1111-4111-8111-111111111111";
const favorite = {
  id: "f1",
  user_id: "u1",
  test_id: TEST_ID,
  category: "gut-health",
  provider: "Medichecks",
  name: "Gut Check",
  // The price of the day it was saved. It must never reach the screen.
  price: 12,
  created_at: "2026-10-01T09:00:00Z",
};
const listedNow: SavedTestNow = {
  id: TEST_ID,
  providerId: "medichecks",
  headline: {
    amount: 59,
    text: "£59.00",
    label: "Home kit",
    shortLabel: "Home kit",
    note: null,
  },
};

const base = () => ({
  favorites: [],
  orders: [],
  savedProviders: [],
  savedTestsNow: undefined,
  savedTestsNowFailed: false,
  savedTestsNowSettled: false,
  retryFavorites: vi.fn(),
  retryOrders: vi.fn(),
  retrySavedProviders: vi.fn(),
  removeFavorite: vi.fn(),
  removeSavedProvider: vi.fn(),
  reorderFavorites: vi.fn(),
  reorderOrders: vi.fn(),
});

describe("saved tests on the dashboard", () => {
  beforeEach(() => {
    state.tab = "favorites";
    state.data = base();
  });

  it("shows the price the listing gives now and links to the test's own page", () => {
    state.data = {
      ...base(),
      favorites: [favorite],
      savedTestsNow: new Map([[TEST_ID, listedNow]]),
      savedTestsNowSettled: true,
    };
    render(<HealthDataHub />);

    expect(screen.getByText("£59.00")).toBeInTheDocument();
    expect(screen.getByText("Home kit")).toBeInTheDocument();
    expect(screen.queryByText("12")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View details" })).toHaveAttribute(
      "href",
      `/provider/medichecks/tests/${TEST_ID}`,
    );
    // The page's label, not the slug the row holds.
    expect(screen.getByText("Gut Health")).toBeInTheDocument();
    expect(screen.queryByText("gut-health")).not.toBeInTheDocument();
  });

  it("says that a saved test is sold out, as every other surface does", () => {
    stock.soldOut = [TEST_ID];
    state.data = {
      ...base(),
      favorites: [favorite],
      savedTestsNow: new Map([[TEST_ID, listedNow]]),
      savedTestsNowSettled: true,
    };
    render(<HealthDataHub />);
    stock.soldOut = [];
    expect(screen.getByText("Sold out at the provider")).toBeInTheDocument();
  });

  it("says the price is being checked until the listing answers", () => {
    state.data = { ...base(), favorites: [favorite] };
    render(<HealthDataHub />);

    expect(screen.getByText("Checking price")).toBeInTheDocument();
    expect(screen.queryByText("12")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "View details" })).toBeNull();
  });

  it("says so when the listing could not be read, and shows no kept price", () => {
    state.data = {
      ...base(),
      favorites: [favorite],
      savedTestsNowFailed: true,
    };
    render(<HealthDataHub />);

    expect(screen.getByText("Price not loaded")).toBeInTheDocument();
    expect(screen.queryByText("12")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "View details" })).toBeNull();
  });

  it("names a saved test the catalogue no longer lists", () => {
    state.data = {
      ...base(),
      favorites: [favorite],
      savedTestsNow: new Map(),
      savedTestsNowSettled: true,
    };
    render(<HealthDataHub />);

    expect(screen.getByText("No longer listed")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "View details" })).toBeNull();
  });

  it("shows no chip for a category no page has", () => {
    state.data = {
      ...base(),
      favorites: [{ ...favorite, category: "old-slug" }],
      savedTestsNow: new Map([[TEST_ID, listedNow]]),
      savedTestsNowSettled: true,
    };
    render(<HealthDataHub />);

    expect(screen.queryByText("old-slug")).not.toBeInTheDocument();
  });
});

describe("a dashboard list that could not be read", () => {
  beforeEach(() => {
    state.data = base();
  });

  it.each([
    [
      "favorites",
      "favoritesFailed",
      "retryFavorites",
      "We could not load your saved tests just now.",
      "You haven't saved any tests yet.",
    ],
    [
      "providers",
      "savedProvidersFailed",
      "retrySavedProviders",
      "We could not load your saved providers just now.",
      "You haven't saved any providers yet.",
    ],
    [
      "orders",
      "ordersFailed",
      "retryOrders",
      "We could not load your orders just now.",
      "You haven't placed any orders yet.",
    ],
  ])(
    "%s: says so and offers another try",
    (tab, failed, retry, said, empty) => {
      state.tab = tab;
      const data = { ...base(), [failed]: true };
      state.data = data;
      render(<HealthDataHub />);

      expect(screen.getByRole("alert")).toHaveTextContent(said);
      expect(screen.queryByText(empty)).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
      expect((data as Record<string, unknown>)[retry]).toHaveBeenCalledTimes(1);
    },
  );
});

describe("saved providers and orders", () => {
  beforeEach(() => {
    state.data = base();
  });

  it("names the button that removes a saved provider", () => {
    state.tab = "providers";
    state.data = {
      ...base(),
      savedProviders: [
        {
          id: "p1",
          user_id: "u1",
          provider_id: "medichecks",
          provider_name: "Medichecks",
          created_at: "2026-10-01T09:00:00Z",
        },
      ],
    };
    render(<HealthDataHub />);

    expect(
      screen.getByRole("button", {
        name: "Remove Medichecks from saved providers",
      }),
    ).toBeInTheDocument();
  });

  const order = (result_url: string | null) => ({
    id: "33333333-3333-4333-8333-333333333333",
    user_id: "u1",
    test_id: TEST_ID,
    name: "Gut Check",
    provider: "Medichecks",
    status: "completed",
    order_date: "2026-10-01T09:00:00Z",
    price: 59,
    result_url,
  });

  it("links to a result only when its address is a web address", () => {
    state.tab = "orders";
    state.data = {
      ...base(),
      orders: [order("https://results.example.org/r/1")],
    };
    const { unmount } = render(<HealthDataHub />);
    const link = screen.getByRole("link", { name: /View results/ });
    expect(link).toHaveAttribute("href", "https://results.example.org/r/1");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    unmount();

    state.data = { ...base(), orders: [order("javascript:alert(1)")] };
    render(<HealthDataHub />);
    expect(screen.queryByRole("link", { name: /View results/ })).toBeNull();
  });
});
