import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { queryStub, type StubCall } from "@/test/query-stub";

const db = vi.hoisted(() => ({
  from: undefined as unknown as (table: string) => unknown,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => db.from(table) },
}));
import { useResolvedRecommendations } from "./useResolvedRecommendations";

const ID = "ef460159-82b6-4407-bca1-467ebad44d1f";
const other = {
  id: "11111111-82b6-4407-bca1-467ebad44d1f",
  provider_id: "medichecks",
  test_name: "Advanced Thyroid Function",
  price: 99,
};
let byId: unknown;
const resolve = () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderHook(
    () =>
      useResolvedRecommendations([
        {
          actualTestId: ID,
          testName: "Thyroid Function",
          providerId: "medichecks",
        },
      ]),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  ).result;
};
beforeEach(() => {
  db.from = queryStub((_table, calls: StubCall[]) =>
    calls.some(([method]) => method === "maybeSingle")
      ? byId
      : { data: [other], error: null },
  ).from;
});

it("shows no other test for a suggested one that is no longer listed", async () => {
  byId = { data: null, error: null };
  const hook = resolve();
  await waitFor(() => expect(hook.current.isSuccess).toBe(true));
  expect(hook.current.data).toEqual([null]);
});

it("keeps a failed read a failure, so it is read again", async () => {
  byId = { data: null, error: { message: "down" } };
  const hook = resolve();
  await waitFor(() => expect(hook.current.isError).toBe(true));
});
