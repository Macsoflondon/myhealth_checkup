import { screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const status = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock("@/api/supabase/priceSync.api", () => ({
  fetchPriceSyncStatus: () => Promise.resolve(status.rows),
  requestPriceSync: vi.fn(),
}));

import { PriceSyncPanel } from "./PriceSyncPanel";
import { renderControl } from "@/test/render-control";

const row = (provider_id: string, cycle: object) => ({
  provider_id,
  active_tests: 9,
  last_cycle: {
    status: "partial",
    started_at: "2027-01-01T06:00:00Z",
    finished_at: "2027-01-01T06:01:00Z",
    tests_seen: 9,
    tests_updated: 0,
    tests_new: 0,
    tests_deactivated: 0,
    prices_changed: 0,
    errors: 1,
    runs: 1,
    ...cycle,
  },
  next_scheduled_at: null,
  queued_jobs: 0,
  next_job_at: null,
  last_requested_at: null,
  last_request_failed_jobs: 0,
  last_request_failure: null,
});

it("shows a sync that held its prices back as no success, with the reason", async () => {
  const held =
    "9 of 9 prices are over 3 times higher or lower than the ones we hold: their format may have changed, so no price was written and no test was added";
  status.rows = [
    row("randox", { problem: held }),
    row("clinilabs", { problem: "a page gave nothing", errors: 2 }),
    // The database before its update gives no reason.
    row("medichecks", { status: "success", errors: 0 }),
  ];
  renderControl(<PriceSyncPanel />);
  expect(await screen.findByText(`Problem: ${held}`)).toBeInTheDocument();
  expect(
    screen.getByText("Main problem: a page gave nothing"),
  ).toBeInTheDocument();
  expect(screen.getAllByText("Partly synced")).toHaveLength(2);
  expect(screen.getAllByText("Synced")).toHaveLength(1);
  expect(screen.getAllByText(/^(?:Main p|P)roblem:/)).toHaveLength(2);
});
