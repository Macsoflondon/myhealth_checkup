import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

const world = vi.hoisted(() => ({ ratings: [] as unknown[] }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: queryStub(() => ({ data: world.ratings, error: null })).from,
  },
}));
import { CategoryFilters } from "../CategoryFilters";

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CategoryFilters sort="popular" onSortChange={() => {}} resultCount={3} />
    </QueryClientProvider>,
  );

it("offers the order by rating only while a rating can be shown", async () => {
  const page = show();
  await new Promise((done) => setTimeout(done, 20));
  expect(screen.queryByRole("option", { name: "Highest rated" })).toBeNull();
  page.unmount();
  world.ratings = [
    {
      provider_id: "medichecks",
      source: "trustpilot",
      source_url: null,
      rating: 4.5,
      review_count: 10,
      checked_at: new Date().toISOString(),
    },
  ];
  show();
  expect(
    await screen.findByRole("option", { name: "Highest rated" }),
  ).toBeTruthy();
});
