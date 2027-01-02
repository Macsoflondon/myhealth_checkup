import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

const { read } = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ select: () => ({ in: read }) }) },
}));

import {
  testDetailsQueryOptions,
  useTestDetailsByIds,
} from "./useTestDetailsByIds";

const ids = (count: number) =>
  Array.from(
    { length: count },
    (_, i) => `0b9f6a1e-5c0d-4d2e-9a43-0f2d0c7a9b1${i}`,
  );

describe.each([1, 6])("the details of %i test(s)", (count) => {
  it("are asked for again after a failed read, never kept as none", async () => {
    const wanted = ids(count);
    const client = new QueryClient({
      defaultOptions: { queries: { retry: 1, retryDelay: 1 } },
    });
    read
      .mockResolvedValueOnce({ data: null, error: new Error("down") })
      .mockResolvedValue({
        data: [{ id: wanted[0], description: "Words.", biomarkers_list: [] }],
        error: null,
      });
    const { result } = renderHook(() => useTestDetailsByIds(wanted), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    expect(result.current).toEqual({});
    await waitFor(() =>
      expect(result.current[wanted[0]!]?.description).toBe("Words."),
    );
  });

  it("fail as a query when the read fails", async () => {
    read.mockReset().mockResolvedValue({ data: null, error: new Error("x") });
    const client = new QueryClient();
    const options = testDetailsQueryOptions(
      ids(count).map((id) => id.replace("0b9f", "1b9f")),
    );
    // A route's prefetch leaves nothing behind, so the browser reads it.
    await client.prefetchQuery({ ...options, retry: false });
    expect(client.getQueryData(options.queryKey)).toBeUndefined();
  });
});
