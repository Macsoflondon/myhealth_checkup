import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { queryStub, type StubCall } from "@/test/query-stub";

const address = vi.hoisted(() => ({ current: {} as Record<string, string> }));
vi.mock("@tanstack/react-router", () => ({
  useSearch: () => address.current,
  useNavigate: () => () => undefined,
}));
const db = vi.hoisted(() => ({
  from: undefined as unknown as (table: string) => unknown,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => db.from(table) },
}));
vi.mock("@/components/layout/StandardPageHero", () => ({
  StandardPageHero: () => null,
}));
import BiomarkerLibraryUI from "../BiomarkerLibraryUI";

const entry = { id: "1", slug: "cat-dander", biomarker_name: "Cat dander" };
const DOWN = { data: null, error: { message: "down" }, count: null };
const found = (rows: object[]) => ({
  data: rows,
  error: null,
  count: rows.length,
});
/** The list of allergens is the read that asks for those categories. */
const isOther = (calls: StubCall[]) =>
  calls.some(([method, [column]]) => method === "in" && column === "category");

let other: unknown;
let providers: unknown;
beforeEach(() => {
  address.current = { search: "cat" };
  other = found([]);
  providers = found([]);
  db.from = queryStub((table, calls) =>
    table === "biomarker_provider_comparison"
      ? providers
      : isOther(calls)
        ? other
        : found([]),
  ).from;
});
const show = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <BiomarkerLibraryUI />
    </QueryClientProvider>,
  );

it("a search that finds an allergen does not also say it found none", async () => {
  other = found([entry]);
  show();
  expect(await screen.findByText("Cat dander")).toBeTruthy();
  expect(screen.queryByText("No biomarkers found")).toBeNull();
});

it("says none was found when neither list holds one", async () => {
  show();
  expect(await screen.findByText("No biomarkers found")).toBeTruthy();
});

it("says so, with another try, when the allergens could not be read", async () => {
  other = DOWN;
  show();
  expect((await screen.findByRole("alert")).textContent).toContain(
    "allergens and infection markers",
  );
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  expect(screen.queryByText("No biomarkers found")).toBeNull();
});

it("an open biomarker says when its providers could not be read", async () => {
  address.current = { search: "cat", biomarker: "cat-dander" };
  other = found([entry]);
  providers = DOWN;
  show();
  expect((await screen.findByRole("alert")).textContent).toContain(
    "We could not load the providers just now.",
  );
});
