import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { queryStub, type StubCall } from "@/test/query-stub";

const url = vi.hoisted(() => ({ current: "" }));
vi.mock("@/lib/router-compat", async () => {
  const { useState } = await import("react");
  return {
    Link: ({ children, to }: { children: ReactNode; to: string }) => (
      <a href={to}>{children}</a>
    ),
    useNavigate: () => vi.fn(),
    useLocation: () => ({ search: url.current ? `?${url.current}` : "" }),
    useSearchParams: () => {
      const [params, setParams] = useState(new URLSearchParams(url.current));
      return [params, setParams];
    },
  };
});
vi.mock("@/layouts/MainLayout", () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/components/sections/CategoryPageBottom", () => ({
  default: () => null,
}));
vi.mock("@/components/layout/StandardPageHero", () => ({
  StandardPageHero: () => null,
}));
const db = vi.hoisted(() => ({
  from: undefined as unknown as (table: string) => unknown,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => db.from(table) },
}));

import CompareTests from "../CompareTests";

const show = (search: string) => {
  url.current = search;
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <CompareTests />
    </QueryClientProvider>,
  );
};

describe("compare page reads", () => {
  let down: boolean;
  let stub: ReturnType<typeof queryStub>;
  const searches = () =>
    stub.queries.filter(({ calls }) =>
      calls.some(
        ([method, [filter]]: StubCall) =>
          method === "or" && String(filter).startsWith("test_name.ilike"),
      ),
    ).length;
  beforeEach(() => {
    down = false;
    stub = queryStub(() =>
      down
        ? { data: null, error: { message: "down" } }
        : { data: [], error: null },
    );
    db.from = stub.from;
  });
  afterEach(() => vi.useRealTimers());

  it("says a category could not be loaded, never that it holds no tests", async () => {
    down = true;
    show("category=thyroid");
    expect(
      await screen.findByText("We could not load tests just now."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/0 tests/)).not.toBeInTheDocument();
    expect(screen.queryByText(/No tests/)).not.toBeInTheDocument();

    down = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByText("0 tests in this category"),
    ).toBeInTheDocument();
  });

  it("does not say a failed search matched nothing", async () => {
    down = true;
    show("search=ferritin");
    expect(
      await screen.findByText("We could not load tests just now."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/No tests matched/)).not.toBeInTheDocument();
  });

  it("still says so when a search matched nothing", async () => {
    show("search=ferritin");
    expect(await screen.findByText(/No tests matched/)).toBeInTheDocument();
  });

  it("the short list on the bare page reports its own failure", async () => {
    down = true;
    show("");
    expect(
      await screen.findByText("We could not load tests just now."),
    ).toBeInTheDocument();
  });

  it("sends one search when the typing stops, and reads no category list", async () => {
    show("category=thyroid");
    await screen.findByText("0 tests in this category");
    vi.useFakeTimers();
    const box = screen.getByRole("searchbox", { name: "Search tests" });
    for (const text of ["i", "ir", "iro", "iron"])
      fireEvent.change(box, { target: { value: text } });
    expect(box).toHaveValue("iron");
    expect(searches()).toBe(0);
    act(() => void vi.advanceTimersByTime(300));
    vi.useRealTimers();
    await waitFor(() => expect(searches()).toBe(1));
    const columns = stub
      .callsOn("provider_tests")
      .filter(([method]) => method === "select")
      .map(([, [list]]) => list);
    expect(columns).not.toContain("category, canonical_category");
  });
});
