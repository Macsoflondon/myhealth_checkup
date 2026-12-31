// @vitest-environment node
import { renderToString } from "react-dom/server";
import {
  QueryClient,
  QueryClientProvider,
  dehydrate,
  hydrate,
} from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

const reads = vi.hoisted(() => ({ record: vi.fn(), soldOut: vi.fn() }));
vi.mock("@/services/provider-accreditation-service", () => ({
  fetchProviderAccreditations: reads.record,
}));
vi.mock("@/services/sold-out-tests", () => ({
  fetchSoldOutTestIds: reads.soldOut,
}));

import { providerAccreditationsQuery } from "@/hooks/queries/useProviderAccreditations";
import { soldOutTestsQuery } from "@/hooks/queries/useSoldOutTests";
import { toShownAccreditations } from "@/lib/provider-accreditation";
import {
  UniversalTestCard,
  type UniversalTestData,
} from "../UniversalTestCard";

const card: UniversalTestData = {
  id: "t-1",
  provider_id: "medichecks",
  collection_routes: null,
  test_name: "Thyroid Function Blood Test",
  price: 39,
  url: "https://provider.example/thyroid",
};

const recordRow = {
  provider_id: "medichecks",
  scheme: "ukas",
  status: "verified",
  holder_name: "Inuvi Diagnostics Limited",
  holder_is_partner: true,
  reference: "10641",
  register_url: null,
  evidence_url: null,
  scope_note: null,
  covers_testing: null,
  checked_on: "2026-12-30",
  is_shown: true,
};

const html = (queryClient: QueryClient, test: UniversalTestData = card) =>
  renderToString(
    <QueryClientProvider client={queryClient}>
      <UniversalTestCard test={test} />
    </QueryClientProvider>,
  );

/** What the root route's loader does before the server renders a page. */
async function loadedOnServer(): Promise<QueryClient> {
  const queryClient = new QueryClient();
  await Promise.all([
    queryClient.prefetchQuery(providerAccreditationsQuery),
    queryClient.prefetchQuery(soldOutTestsQuery),
  ]);
  return queryClient;
}

describe("a test card rendered on the server", () => {
  it("has no window or document to lean on", () => {
    expect(typeof window).toBe("undefined");
    expect(typeof document).toBe("undefined");
  });

  it("carries the record's badge and the sold-out mark in the HTML", async () => {
    reads.record.mockResolvedValue(toShownAccreditations([recordRow]));
    reads.soldOut.mockResolvedValue(["t-1"]);
    const markup = html(await loadedOnServer());
    expect(markup).toContain("UKAS partner lab");
    expect(markup).toContain(
      "Analysed by a UKAS-accredited partner laboratory",
    );
    expect(markup).toContain("Sold out at the provider");
    expect(markup).not.toMatch(/aria-label="Book /);
  });

  it("renders the same HTML from the state the browser hydrates with", async () => {
    reads.record.mockResolvedValue(toShownAccreditations([recordRow]));
    reads.soldOut.mockResolvedValue([]);
    const onServer = await loadedOnServer();
    // src/router.tsx sends the query cache to the browser as JSON.
    const sent = JSON.parse(JSON.stringify(dehydrate(onServer)));
    const inBrowser = new QueryClient();
    hydrate(inBrowser, sent);
    expect(html(inBrowser)).toBe(html(onServer));
    expect(html(inBrowser)).toContain("UKAS partner lab");
  });

  it("shows no badge and no sold-out mark when either read failed", async () => {
    reads.record.mockRejectedValue(new Error("no such table"));
    reads.soldOut.mockRejectedValue(new Error("no such column"));
    const markup = html(await loadedOnServer());
    expect(markup).not.toMatch(/UKAS|CQC|ISO 15189/);
    expect(markup).not.toContain("Sold out");
    expect(markup).toMatch(/aria-label="Book /);
  });
});
