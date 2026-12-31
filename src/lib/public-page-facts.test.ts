import { readFileSync } from "node:fs";
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const reads = vi.hoisted(() => ({ record: vi.fn(), soldOut: vi.fn() }));
vi.mock("@/services/provider-accreditation-service", () => ({
  fetchProviderAccreditations: reads.record,
}));
vi.mock("@/services/sold-out-tests", () => ({
  fetchSoldOutTestIds: reads.soldOut,
}));

import { providerAccreditationsQuery } from "@/hooks/queries/useProviderAccreditations";
import { soldOutTestsQuery } from "@/hooks/queries/useSoldOutTests";
import { prefetchPublicPageFacts } from "./public-page-facts";

describe("what every public page reads before it renders", () => {
  beforeEach(() => {
    reads.record.mockReset();
    reads.soldOut.mockReset();
  });

  it("holds the accreditation record and the sold-out list when the page renders", async () => {
    const record = [{ providerId: "clinilabs", scheme: "ukas" }];
    reads.record.mockResolvedValue(record);
    reads.soldOut.mockResolvedValue(["t-1"]);
    const queryClient = new QueryClient();
    await prefetchPublicPageFacts(queryClient, "/tests/thyroid");
    expect(queryClient.getQueryData(providerAccreditationsQuery.queryKey)).toBe(
      record,
    );
    expect(queryClient.getQueryData(soldOutTestsQuery.queryKey)).toEqual([
      "t-1",
    ]);
  });

  it("does not read again on the next page while the record is fresh", async () => {
    reads.record.mockResolvedValue([]);
    reads.soldOut.mockResolvedValue([]);
    const queryClient = new QueryClient();
    await prefetchPublicPageFacts(queryClient, "/");
    await prefetchPublicPageFacts(queryClient, "/compare");
    expect(reads.record).toHaveBeenCalledTimes(1);
    expect(reads.soldOut).toHaveBeenCalledTimes(1);
  });

  it("never fails the page when a read fails, and leaves the failure for the render to report", async () => {
    reads.record.mockRejectedValue(new Error("no such table"));
    reads.soldOut.mockResolvedValue([]);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    await expect(
      prefetchPublicPageFacts(queryClient, "/"),
    ).resolves.toBeUndefined();
    expect(
      queryClient.getQueryData(providerAccreditationsQuery.queryKey),
    ).toBeUndefined();
    // src/router.tsx marks a render with a failed query as degraded.
    expect(
      queryClient.getQueryState(providerAccreditationsQuery.queryKey)?.status,
    ).toBe("error");
  });

  it("reads nothing on an admin or account page", async () => {
    const queryClient = new QueryClient();
    for (const path of ["/control", "/control/clicks", "/admin/login"])
      await prefetchPublicPageFacts(queryClient, path);
    expect(reads.record).not.toHaveBeenCalled();
    expect(reads.soldOut).not.toHaveBeenCalled();
  });

  it("is called by the root route's loader, which every page passes through", () => {
    const root = readFileSync("src/routes/__root.tsx", "utf8");
    expect(root).toMatch(
      /loader: async \(\{ context, location \}\) => \{[\s\S]{0,200}prefetchPublicPageFacts\(context\.queryClient, location\.pathname\)/,
    );
  });
});
