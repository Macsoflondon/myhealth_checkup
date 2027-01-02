import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { activeTestCountQuery, useActiveTestCount } from "./useActiveTestCount";

const answer = vi.hoisted(() => ({
  value: { count: 765, error: null } as {
    count: number | null;
    error: unknown;
  },
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    // Only the tests listed now: any other read gives a wrong figure.
    from: (table: string) => ({
      select: () => ({
        eq: async (column: string, value: unknown) =>
          table === "provider_tests" && column === "is_active" && value === true
            ? answer.value
            : { count: 953, error: null },
      }),
    }),
  },
}));

function wrapper(client: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}
const newClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } });

describe("useActiveTestCount", () => {
  beforeEach(() => {
    answer.value = { count: 765, error: null };
  });

  it("gives the live count", async () => {
    const { result } = renderHook(() => useActiveTestCount(), {
      wrapper: wrapper(newClient()),
    });
    await waitFor(() => expect(result.current).toBe(765));
  });

  it("gives no figure when the read fails", async () => {
    answer.value = { count: null, error: { message: "down" } };
    const client = newClient();
    const { result } = renderHook(() => useActiveTestCount(), {
      wrapper: wrapper(client),
    });
    await waitFor(() =>
      expect(client.getQueryState(activeTestCountQuery.queryKey)?.status).toBe(
        "error",
      ),
    );
    expect(result.current).toBeNull();
  });

  it("gives no figure when the catalogue answers zero", async () => {
    answer.value = { count: 0, error: null };
    const client = newClient();
    const { result } = renderHook(() => useActiveTestCount(), {
      wrapper: wrapper(client),
    });
    await waitFor(() =>
      expect(client.getQueryState(activeTestCountQuery.queryKey)?.status).toBe(
        "error",
      ),
    );
    expect(result.current).toBeNull();
  });

  it("holds no typed figure to fall back on", () => {
    const source = readFileSync(
      resolve("src/hooks/queries/useActiveTestCount.ts"),
      "utf8",
    );
    expect(source).not.toMatch(/FALLBACK|=\s*\d{2,}\s*;/);
  });
});
