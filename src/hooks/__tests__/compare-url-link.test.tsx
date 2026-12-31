import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CompareTestData } from "@/types";

const url = vi.hoisted(() => ({ current: "" }));
vi.mock("@/lib/router-compat", () => ({
  useSearchParams: () => {
    const [params, setParams] = useState(new URLSearchParams(url.current));
    return [
      params,
      (update: (prev: URLSearchParams) => URLSearchParams) =>
        setParams((prev) => {
          const next = update(prev);
          url.current = next.toString();
          return next;
        }),
    ];
  },
}));
const { getTestsByIds, getPanelTests } = vi.hoisted(() => ({
  getTestsByIds: vi.fn(),
  getPanelTests: vi.fn(),
}));
vi.mock("@/services/CompareService", () => ({
  CompareService: { getTestsByIds, getPanelTests },
}));

import { useCompareUrlSync } from "@/hooks/useCompareUrlSync";
import { compareStore } from "@/stores/compareStore";

const test = (id: string): CompareTestData => ({
  id,
  name: `Test ${id}`,
  provider: "Medichecks",
  providerLogo: "",
  collection_routes: null,
  price: 59,
  category: "",
  description: "",
  available: true,
  features: { turnaround: "", collection: "" },
});

const open = (search: string) => {
  url.current = search;
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderHook(() => useCompareUrlSync(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
};

describe("a shared comparison link", () => {
  let listed: string[];
  beforeEach(() => {
    compareStore.clear();
    listed = ["a", "b"];
    getTestsByIds
      .mockReset()
      .mockImplementation(async (ids: string[]) =>
        ids.filter((id) => listed.includes(id)).map(test),
      );
    getPanelTests.mockReset();
  });

  it("keeps saying which tests are gone after the address drops them", async () => {
    const { result } = open("ids=a,gone,b");
    await waitFor(() => expect(url.current).toBe("ids=a%2Cb"));
    expect(result.current.selected.map((t) => t.id)).toEqual(["a", "b"]);
    expect(result.current.missingIds).toEqual(["gone"]);
    // The refresh of the stored rows that follows changes nothing.
    await act(async () => {});
    expect(result.current.missingIds).toEqual(["gone"]);
  });

  it("says so when none of its tests is listed", async () => {
    const { result } = open("ids=gone,lost");
    await waitFor(() =>
      expect(result.current.missingIds).toEqual(["gone", "lost"]),
    );
    expect(result.current.selected).toEqual([]);
    expect(result.current.loadFailed).toBe(false);
  });

  it("keeps its ids when the read fails, and loads on another try", async () => {
    getTestsByIds.mockRejectedValue(new Error("down"));
    const { result } = open("ids=a,b");
    await waitFor(() => expect(result.current.loadFailed).toBe(true));
    expect(url.current).toBe("ids=a,b");
    expect(result.current.missingIds).toEqual([]);

    getTestsByIds.mockImplementation(async (ids: string[]) => ids.map(test));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.selected).toHaveLength(2));
    expect(result.current.loadFailed).toBe(false);
  });

  it("leaves out and names a stored test the catalogue no longer lists", async () => {
    compareStore.set([test("a"), test("old")]);
    const { result } = open("");
    await waitFor(() => expect(result.current.missingIds).toEqual(["old"]));
    expect(result.current.selected.map((t) => t.id)).toEqual(["a"]);
  });

  it("keeps the stored tests when their refresh fails", async () => {
    compareStore.set([test("a"), test("b")]);
    getTestsByIds.mockRejectedValue(new Error("down"));
    const { result } = open("");
    await waitFor(() => expect(getTestsByIds).toHaveBeenCalled());
    await act(async () => {});
    expect(result.current.selected).toHaveLength(2);
    expect(result.current.missingIds).toEqual([]);
  });

  it("reports a panel that could not be read", async () => {
    getPanelTests.mockRejectedValue(new Error("down"));
    const { result } = open("panel=full-blood-count");
    await waitFor(() => expect(result.current.loadFailed).toBe(true));
  });
});
