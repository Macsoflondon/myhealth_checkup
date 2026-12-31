import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

vi.mock("@/layouts/MainLayout", () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/components/sections/CategoryPageBottom", () => ({
  default: () => null,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: queryStub(() => ({ data: [], error: null })).from },
}));
import CompareTests from "../CompareTests";

it("follows the address: a link to the whole list, back, and another search", async () => {
  const root = createRootRoute();
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: "/compare",
        component: CompareTests,
      }),
    ]),
    history: createMemoryHistory({
      initialEntries: ["/compare?category=thyroid"],
    }),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  expect(await screen.findByText("0 tests in this category")).toBeTruthy();
  const go = (search: Record<string, string>) =>
    act(() =>
      router.navigate({ to: "/compare" as never, search: search as never }),
    );

  await go({});
  expect(
    await screen.findByRole("heading", { name: "Compare by goal" }),
  ).toBeTruthy();
  expect(screen.queryByText(/in this category/)).toBeNull();

  await go({ search: "ferritin" });
  const box = screen.getByRole("searchbox", { name: "Search tests" });
  expect(box).toHaveProperty("value", "ferritin");
  await go({ search: "25" });
  expect(box).toHaveProperty("value", "25");

  await act(async () => {
    router.history.go(-3);
    await new Promise((done) => setTimeout(done, 50));
  });
  expect(await screen.findByText("0 tests in this category")).toBeTruthy();
  expect(box).toHaveProperty("value", "");
});
