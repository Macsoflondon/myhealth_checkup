/** Clicks, Revenue, Traffic and the Command centre: what an admin sees. */
import { screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";
import { renderControl } from "@/test/render-control";

const address = vi.hoisted(() => ({ range: "28d" }));
const db = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  invoke: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: db.rpc, from: db.from },
}));
vi.mock("@/lib/edgeInvoke", async (original) => ({
  ...(await original<typeof import("@/lib/edgeInvoke")>()),
  edgeInvoke: db.invoke,
}));
vi.mock("@/lib/router-compat", async () => ({
  ...(await import("@/test/render-control")).routerStub,
  useSearchParams: () => [
    new URLSearchParams({ range: address.range }),
    vi.fn(),
  ],
}));
vi.mock("../health-line", () => ({ HealthLine: () => null }));

import ClicksSection from "./ClicksSection";
import CommandSection from "./CommandSection";
import PluginsSection from "./PluginsSection";
import RevenueSection from "./RevenueSection";
import TrafficSection from "./TrafficSection";

const now = () => new Date().toISOString();
const clicksSummary = (over: object = {}) => ({
  from: now(),
  to: now(),
  generated_at: now(),
  method: {
    burst_window_seconds: 120,
    burst_min_clicks: 10,
    timezone: "Europe/London",
  },
  totals: {
    raw: 40,
    qualified: 11,
    excluded: 29,
    excluded_by_reason: { burst: 29 },
  },
  previous: { raw: 0, qualified: 0 },
  daily: [],
  by_provider: [],
  by_placement: [],
  top_pages: [],
  top_tests: [],
  excluded_bursts: [],
  last_click_at: now(),
  last_qualified_click_at: now(),
  tracking_since: now(),
  not_recorded: { clicks: 0, times_total: 0, times: [] },
  ...over,
});
const revenueSummary = (over: object = {}) => ({
  from: now(),
  to: now(),
  generated_at: now(),
  totals: {
    conversions: 0,
    pending: 0,
    confirmed: 0,
    reversed: 0,
    commission_gbp: 0,
    commission_confirmed_gbp: 0,
    commission_pending_gbp: 0,
    commission_reversed_gbp: 0,
    order_value_gbp: 0,
    attributed: 0,
    unattributed: 0,
    missing_commission: 0,
  },
  previous: { conversions: 0, commission_gbp: 0 },
  daily: [],
  by_provider: [],
  by_source: [],
  last_converted_at: null,
  last_imported_at: null,
  earliest_converted_at: null,
  ...over,
});

let rpcs: Record<string, unknown>;
let tables: Record<string, unknown>;
const down = { data: null, error: { message: "connection reset by peer" } };

beforeEach(() => {
  address.range = "28d";
  for (const fn of Object.values(db)) fn.mockReset();
  rpcs = {
    os_clicks_summary: { data: clicksSummary(), error: null },
    os_revenue_summary: { data: revenueSummary(), error: null },
  };
  tables = {};
  db.rpc.mockImplementation((name: string) =>
    Promise.resolve(rpcs[name] ?? { data: [], error: null }),
  );
  db.from.mockImplementation(
    queryStub((name) => tables[name] ?? { data: [], error: null }).from,
  );
  db.invoke.mockResolvedValue({
    plugins: [],
    ai_available: false,
    checked_at: now(),
  });
});

describe("Provider clicks", () => {
  it("says when a cap was reached and how many clicks it left out", async () => {
    rpcs.os_clicks_summary = {
      data: clicksSummary({
        not_recorded: {
          clicks: 12,
          times_total: 1,
          times: [
            {
              cap: "hourly",
              started_at: "2026-12-31T10:20:00Z",
              ended_at: "2026-12-31T10:59:00Z",
              clicks: 12,
            },
          ],
        },
      }),
      error: null,
    };
    renderControl(<ClicksSection />);
    expect(await screen.findByText("Clicks not recorded")).toBeTruthy();
    expect(
      screen.getByText("All addresses together passed 600 clicks in an hour"),
    ).toBeTruthy();
    expect(screen.getByText(/10:20.*10:59/)).toBeTruthy();
  });

  it("shows no cap panel when none was reached, or before the update", async () => {
    rpcs.os_clicks_summary = {
      data: clicksSummary({ not_recorded: undefined }),
      error: null,
    };
    renderControl(<ClicksSection />);
    expect(
      await screen.findByText(/Rapid clicks from one address: 29/),
    ).toBeTruthy();
    expect(screen.queryByText("Clicks not recorded")).toBeNull();
  });

  it("states the three limits", async () => {
    const { container } = renderControl(<ClicksSection />);
    await screen.findByText("Automated traffic excluded");
    const text = (container.textContent ?? "").replace(/\s+/g, " ");
    expect(text).toContain("first 20 in 10 minutes");
    expect(text).toContain("at most 200 clicks in 10 minutes");
    expect(text).toContain("at most 600 clicks an hour");
  });
});

describe("a refresh that fails", () => {
  const stale = /The refresh at .* failed, so these figures are from/;
  const day = (date: string) => ({
    date,
    clicks: 4,
    impressions: 90,
    ctr: 0.04,
    position: 8,
  });
  const site = [
    {
      plugin_id: "search_console",
      dataset: "daily",
      payload: { days: [day("2026-12-27"), day("2026-12-28")] },
      period_start: null,
      period_end: null,
      fetched_at: now(),
    },
  ];

  it.each([
    ["Provider clicks", ClicksSection, "Qualified clicks"],
    ["Revenue", RevenueSection, "Affiliate commission"],
    ["Traffic", TrafficSection, "Search clicks per day"],
    ["Command centre", CommandSection, "Headline figures"],
  ])("%s keeps the figures and says they are old", async (_, Page, shown) => {
    tables.os_plugin_snapshots = { data: site, error: null };
    const { client } = renderControl(<Page />);
    expect((await screen.findAllByText(shown)).length).toBeGreaterThan(0);
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(screen.queryByText(stale)).toBeNull();

    rpcs = { os_clicks_summary: down, os_revenue_summary: down };
    tables = { os_plugin_snapshots: down };
    await client.refetchQueries();
    expect((await screen.findAllByText(stale)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(shown).length).toBeGreaterThan(0);
  });

  it("shows only the reason when nothing was ever read", async () => {
    tables = { os_plugin_snapshots: down };
    renderControl(<TrafficSection />);
    expect(
      await screen.findByText(/could not be loaded.*connection reset/),
    ).toBeTruthy();
    expect(screen.queryByText("Google Search Console")).toBeNull();
  });
});

describe("Traffic comparisons", () => {
  const history = (days: number) => [
    {
      plugin_id: "search_console",
      dataset: "daily",
      payload: {
        days: Array.from({ length: days }, (_, i) => ({
          date: new Date(Date.UTC(2026, 11, 28) - (days - 1 - i) * 86_400_000)
            .toISOString()
            .slice(0, 10),
          clicks: 1,
          impressions: 20,
          ctr: 0.05,
          position: 9,
        })),
      },
      period_start: null,
      period_end: null,
      fetched_at: now(),
    },
  ];

  it("90 days has a previous period once 180 days are stored", async () => {
    address.range = "90d";
    tables.os_plugin_snapshots = { data: history(180), error: null };
    renderControl(<TrafficSection />);
    expect(await screen.findByText("Previous 90 days: 90")).toBeTruthy();
    expect(screen.queryByText(/Changes need/)).toBeNull();
  });

  it("says what is missing while the history is short", async () => {
    address.range = "90d";
    tables.os_plugin_snapshots = { data: history(120), error: null };
    renderControl(<TrafficSection />);
    expect(await screen.findByText(/Changes need 180 days/)).toBeTruthy();
  });
});

describe("Plugins", () => {
  it("shows the last sync and test however old they are", async () => {
    const run = (trigger: string, started_at: string) => ({
      id: 1,
      plugin_id: "search_console",
      trigger,
      status: "ok",
      started_at,
      finished_at: started_at,
      records: null,
      message: `The ${trigger} answer.`,
    });
    rpcs.os_plugin_last_runs = {
      data: [run("cron", now()), run("test", "2026-10-22T19:39:51Z")],
      error: null,
    };
    renderControl(<PluginsSection />);
    expect(await screen.findByText("The test answer.")).toBeTruthy();
    expect(screen.getByText("The cron answer.")).toBeTruthy();
    expect(screen.queryByText(/None in the latest/)).toBeNull();
  });
});

describe("Command centre", () => {
  it("shows the insights while the plugin status has not answered", async () => {
    db.invoke.mockReturnValue(new Promise(() => {}));
    renderControl(<CommandSection />);
    expect(
      await screen.findByText(/Checking whether a briefing can be written/),
    ).toBeTruthy();
    expect(db.invoke).toHaveBeenCalledWith(
      "os-plugins",
      { action: "status" },
      { timeoutMs: 20_000 },
    );
  });
});

describe("Site status in the Command centre", () => {
  const checkedHoursAgo = (hours: number) => {
    const at = new Date(Date.now() - hours * 3_600_000).toISOString();
    tables["os_plugin_snapshots"] = {
      data: [
        {
          plugin_id: "site_status",
          dataset: "checks",
          fetched_at: at,
          period_start: null,
          period_end: null,
          payload: {
            latest: [
              {
                url: "https://site.example/",
                ok: true,
                status: 200,
                problem: null,
                final_url: null,
                latency_ms: 90,
                checked_at: at,
              },
            ],
            history: [],
          },
        },
      ],
      error: null,
    };
  };

  it("says up only while the checks run", async () => {
    checkedHoursAgo(1);
    renderControl(<CommandSection />);
    expect(await screen.findByText("Serving pages")).toBeTruthy();
  });

  it("does not say up once the checks have stopped", async () => {
    checkedHoursAgo(9);
    renderControl(<CommandSection />);
    expect(await screen.findByText("The checks have stopped")).toBeTruthy();
    expect(screen.getByText("Not known")).toBeTruthy();
    expect(screen.queryByText("Serving pages")).toBeNull();
  });
});
