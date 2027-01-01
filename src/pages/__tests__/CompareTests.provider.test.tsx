import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { queryStub, type StubCall } from "@/test/query-stub";
import { TestProviders } from "@/test/test-providers";

const url = vi.hoisted(() => ({ current: "" }));
vi.mock("@/lib/router-compat", () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
  useNavigate: () => vi.fn(),
  useLocation: () => ({ search: `?${url.current}` }),
  useSearchParams: () => [new URLSearchParams(url.current), vi.fn()],
}));
vi.mock("@/layouts/MainLayout", () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/components/sections/CategoryPageBottom", () => ({
  default: () => null,
}));
const cards = vi.hoisted(() => ({ ids: [] as unknown[] }));
vi.mock("@/components/cards/UnifiedTestCard", () => ({
  UnifiedTestCard: ({
    name,
    testDetails,
  }: {
    name: string;
    testDetails: { provider_id: string };
  }) => {
    cards.ids.push(testDetails.provider_id);
    return <p data-testid="card">{name}</p>;
  },
}));

const ROWS = [
  { id: "a", provider_id: "randox", test_name: "Randox Heart" },
  { id: "b", provider_id: "clinilabs", test_name: "Clinilabs Iron" },
].map((row) => ({
  ...row,
  price: 50,
  is_active: true,
  is_addon: false,
  canonical_category: "general-health",
  category: "General Health",
}));
/** The rows a read names a provider for, or all of them. */
const answer = (_table: string, calls: StubCall[]) => {
  const named = calls.flatMap(([, [column, value]]) =>
    column === "provider_id" ? [value].flat() : [],
  );
  const later = calls.some(
    ([method, [from]]) => method === "range" && Number(from) > 0,
  );
  return {
    data: later
      ? []
      : ROWS.filter((r) => !named.length || named.includes(r.provider_id)),
    error: null,
  };
};
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => queryStub(answer).from(table) },
}));

import CompareTests from "../CompareTests";

afterEach(() => {
  cleanup();
  cards.ids = [];
});

it.each(["randox", "randox-health"])(
  "lists the tests of the provider a saved provider links to: %s",
  async (provider) => {
    url.current = `provider=${provider}`;
    render(<CompareTests />, { wrapper: TestProviders });
    expect(await screen.findByText("1 test from Randox Health")).toBeTruthy();
    expect(screen.getAllByTestId("card").map((c) => c.textContent)).toEqual([
      "Randox Heart",
    ]);
    // The id, not its name with dashes: clicks are counted under it.
    expect(new Set(cards.ids)).toEqual(new Set(["randox"]));
  },
);

it("says nothing of a provider we do not know", async () => {
  url.current = "provider=Buy+now";
  render(<CompareTests />, { wrapper: TestProviders });
  expect(
    await screen.findByText("We list no tests here at the moment."),
  ).toBeTruthy();
  expect(document.body.textContent).not.toMatch(/buy.now/i);
});
