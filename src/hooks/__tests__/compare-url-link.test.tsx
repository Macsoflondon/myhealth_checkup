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

  it("waits for the read before it shows a test the browser kept", async () => {
    compareStore.set([{ ...test("a"), price: 12 }]);
    let answer: (rows: CompareTestData[]) => void = () => {};
    getTestsByIds.mockImplementation(
      () => new Promise<CompareTestData[]>((resolve) => (answer = resolve)),
    );
    const { result } = open("");
    await waitFor(() => expect(getTestsByIds).toHaveBeenCalled());
    // The kept row holds an old price. Nothing shows until the read answers.
    expect(result.current.selected).toEqual([]);
    expect(result.current.isHydrating).toBe(true);
    expect(result.current.loadFailed).toBe(false);

    await act(async () => answer([test("a")]));
    await waitFor(() => expect(result.current.isHydrating).toBe(false));
    expect(result.current.selected.map((t) => t.price)).toEqual([59]);
  });

  it("says the read failed, and never shows the kept price in its place", async () => {
    compareStore.set([
      { ...test("a"), price: 12 },
      { ...test("b"), price: 12 },
    ]);
    getTestsByIds.mockRejectedValue(new Error("down"));
    const { result } = open("");
    await waitFor(() => expect(result.current.loadFailed).toBe(true));
    expect(result.current.selected).toEqual([]);
    expect(result.current.isHydrating).toBe(false);
    expect(result.current.missingIds).toEqual([]);
    // The choice itself is not lost: the tests are still selected.
    expect(compareStore.getAll().map((t) => t.id)).toEqual(["a", "b"]);

    getTestsByIds.mockImplementation(async (ids: string[]) => ids.map(test));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.selected).toHaveLength(2));
    expect(result.current.loadFailed).toBe(false);
    expect(result.current.selected.map((t) => t.price)).toEqual([59, 59]);
  });

  it("keeps showing the tests read in this visit when one is removed", async () => {
    compareStore.set([test("a"), test("b")]);
    const { result } = open("");
    await waitFor(() => expect(result.current.selected).toHaveLength(2));

    // The next read fails. The row that stays was read a moment ago.
    getTestsByIds.mockRejectedValue(new Error("down"));
    act(() => compareStore.remove("b"));
    await waitFor(() => expect(getTestsByIds).toHaveBeenCalledTimes(2));
    await act(async () => {});
    expect(result.current.selected.map((t) => t.id)).toEqual(["a"]);
    expect(result.current.loadFailed).toBe(false);
    expect(result.current.isHydrating).toBe(false);
  });

  it("does not show a kept row that another tab wrote over a read one", async () => {
    compareStore.set([{ ...test("a"), price: 12 }]);
    const { result } = open("");
    await waitFor(() =>
      expect(result.current.selected.map((t) => t.price)).toEqual([59]),
    );

    act(() => compareStore.set([{ ...test("a"), price: 12 }]));
    expect(result.current.selected.map((t) => t.price)).toEqual([59]);
  });

  it("reports a panel that could not be read", async () => {
    getPanelTests.mockRejectedValue(new Error("down"));
    const { result } = open("panel=full-blood-count");
    await waitFor(() => expect(result.current.loadFailed).toBe(true));
  });
});
