import { act, fireEvent, screen, within } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";
import { renderControl } from "@/test/render-control";

const db = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  start: "",
  invoke: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: db.rpc,
    from: db.from,
    auth: { getUser: async () => ({ data: { user: { id: "me" } } }) },
  },
}));
vi.mock("@/lib/edgeInvoke", () => ({ edgeInvoke: db.invoke }));
vi.mock("@/lib/router-compat", async () => ({
  ...(await import("@/test/render-control")).routerStub,
  useSearchParams: () => {
    const [params, setParams] = useState(new URLSearchParams(db.start));
    return [
      params,
      (next: (previous: URLSearchParams) => URLSearchParams) =>
        setParams((previous) => next(previous)),
    ];
  },
}));

import { fetchSocSignals } from "@/api/supabase/socWatch.api";
import { SocWatchDashboard } from "../soc-watch-dashboard";

const summary = {
  since: "2026-12-22T13:00:00Z",
  generated_at: "2026-12-29T13:00:00Z",
  incidents: { critical: 0, high: 1, medium: 13, low: 1, acknowledged: 0 },
  functions: {
    calls: 4017,
    failures: 303,
    refused: 42,
    kept_from: "2026-12-14T04:00:00Z",
  },
  protected_calls: { total: 192, denied: 1 },
  cron: { runs: 26284, not_started: 0, failing_now: 0 },
  csp_reports: 1,
  scraper_alerts: { raised: 0, open: 0 },
  security_scans: { total: 800, unreviewed_changes: 18 },
  latest_scan: {
    total: 6,
    errors: 0,
    warnings: 6,
    scanned_at: "2026-12-29T13:00:00Z",
  },
  rate_limits: { requests: 40, callers: 7 },
  audit_events: 0,
  role_changes: 0,
};
const failure = (n: number) => ({
  id: `f${n}`,
  function_name: "mhc-page-scrape",
  status: "error",
  error_message: "HTTP 401",
  http_status: 401,
  duration_ms: 4,
  created_at: `2026-12-28T06:${String(n % 60).padStart(2, "0")}:00Z`,
  triggered_by: "cron",
});
const stub = (tables: Record<string, unknown>) => {
  const q = queryStub(
    (table) => tables[table] ?? { data: [], error: null, count: 0 },
  );
  db.from.mockImplementation(q.from);
  return q;
};
const incident = {
  id: "i1",
  severity: "high",
  status: "open",
  source: "edge-function",
  title: "mhc-page-scrape keeps failing",
  entity: "mhc-page-scrape",
  signal_count: 100,
  last_seen_at: "2026-12-28T06:28:00Z",
  first_seen_at: "2026-12-28T00:28:00Z",
  assignee_id: null,
};

beforeEach(() => {
  db.start = "";
  for (const fn of [db.rpc, db.from, db.invoke]) fn.mockReset();
  db.rpc.mockResolvedValue({ data: summary, error: null });
});

describe("the rows behind SOC watch", () => {
  it("asks only for real failures, and says how many match", async () => {
    const q = stub({
      edge_function_logs: {
        data: Array.from({ length: 100 }, (_, n) => failure(n)),
        error: null,
        count: 303,
      },
    });
    const read = await fetchSocSignals(7);
    expect(read.matching["edge-function"]).toBe(303);
    expect(q.callsOn("edge_function_logs")).toContainEqual([
      "or",
      ["status.eq.error,http_status.gte.500"],
    ]);
    // A successful scan or call is not something to look at.
    expect(q.callsOn("security_scan_snapshots")).toContainEqual([
      "eq",
      ["has_diff", true],
    ]);
    expect(q.callsOn("protected_call_log")).toContainEqual([
      "neq",
      ["status", "allowed"],
    ]);
  });

  it("names a source it could not read, and fails when it could read none", async () => {
    stub({
      csp_reports: { data: null, error: { message: "timeout" }, count: null },
    });
    const read = await fetchSocSignals(7);
    expect(read.unread).toEqual([{ source: "csp", reason: "timeout" }]);
    expect(read.matching.csp).toBeUndefined();

    const refused = { data: null, error: { message: "timeout" }, count: null };
    db.from.mockImplementation(queryStub(() => refused).from);
    await expect(fetchSocSignals(7)).rejects.toThrow("timeout");
  });
});

describe("SOC watch tab", () => {
  it("shows the week's failures in full, and opens the rows behind them", async () => {
    stub({
      edge_function_logs: {
        data: Array.from({ length: 100 }, (_, n) => failure(n)),
        error: null,
        count: 303,
      },
    });
    renderControl(<SocWatchDashboard />);
    expect(await screen.findByText("303")).toBeInTheDocument();
    expect(
      screen.getByText("Function failures, last 7 days"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/42 more were refused as designed/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Of 4,017 calls" }));
    expect(
      await screen.findByText(/function failures \(100 of 303\)/),
    ).toBeInTheDocument();
    expect(screen.getByText("50 of 100 shown")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show 50 more" }));
    expect(screen.getByText("100 of 100 shown")).toBeInTheDocument();
  });

  it("opens on the rows another tab linked to", async () => {
    db.start = "source=edge-function";
    stub({});
    renderControl(<SocWatchDashboard />);
    expect(
      await screen.findByRole("button", { name: "Function failures (0)" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("shows no figure when the counts cannot be read, and still lists the rows", async () => {
    db.rpc.mockResolvedValue({ data: null, error: { message: "timeout" } });
    stub({
      edge_function_logs: { data: [failure(1)], error: null, count: 1 },
    });
    renderControl(<SocWatchDashboard />);
    expect(
      await screen.findByText(/security figures could not be loaded/),
    ).toBeInTheDocument();
    expect(screen.queryByText("Jobs failing now")).toBeNull();
    expect(await screen.findByText("1 of 1 shown")).toBeInTheDocument();
  });

  it("shows no alert figure that nothing can raise", async () => {
    // No function writes to operational_alerts, so its 0 read as all clear.
    // The database still sends the figure for pages published before this.
    db.rpc.mockResolvedValue({
      data: { ...summary, operational_alerts: { raised: 0, open: 0 } },
      error: null,
    });
    stub({});
    renderControl(<SocWatchDashboard />);
    expect(await screen.findByText("Price sync alerts")).toBeTruthy();
    expect(screen.queryByText("Operational alerts")).toBeNull();
  });

  it("says when the log is shorter than the period", async () => {
    db.rpc.mockResolvedValue({
      data: { ...summary, since: "2026-11-29T13:00:00Z" },
      error: null,
    });
    stub({});
    renderControl(<SocWatchDashboard />);
    expect(
      await screen.findByText(/goes back to 14 Dec 2026/),
    ).toBeInTheDocument();
  });
});

describe("Incidents", () => {
  const list = (over: object = {}) =>
    stub({
      soc_incidents: { data: [incident], error: null, count: 1, ...over },
    });

  it("reads the list again after an action and shows why one failed", async () => {
    db.start = "tab=incidents";
    const q = list();
    renderControl(<SocWatchDashboard />);
    const button = await screen.findByRole("button", { name: "Acknowledge" });
    const before = q.queries.filter((x) => x.table === "soc_incidents").length;
    await act(async () => {
      fireEvent.click(button);
    });
    // The first press asks. Nothing is written yet.
    expect(
      q.callsOn("soc_incidents").filter(([method]) => method === "update"),
    ).toHaveLength(0);
    await act(async () => {
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", {
          name: "Acknowledge",
        }),
      );
    });
    const updates = q
      .callsOn("soc_incidents")
      .filter(([method]) => method === "update");
    expect(updates).toHaveLength(1);
    // The update itself, then the list once more.
    await vi.waitFor(() =>
      expect(
        q.queries.filter((x) => x.table === "soc_incidents").length,
      ).toBeGreaterThanOrEqual(before + 2),
    );
  });

  it("counts what matches, not what is listed", async () => {
    db.start = "tab=incidents";
    list({ count: 264 });
    renderControl(<SocWatchDashboard />);
    expect(await screen.findByText("264 active")).toBeInTheDocument();
    expect(
      screen.getByText(/The newest 1 of 264 are listed/),
    ).toBeInTheDocument();
  });

  it("asks before a playbook action changes alerts", async () => {
    db.start = "tab=incidents";
    stub({
      soc_incidents: {
        data: [{ ...incident, source: "scraper-alert" }],
        error: null,
        count: 1,
      },
    });
    db.invoke.mockResolvedValue({ affected: 3 });
    renderControl(<SocWatchDashboard />);
    fireEvent.click(await screen.findByText("mhc-page-scrape keeps failing"));
    const label = "Acknowledge all matching scraper alerts";
    fireEvent.click(await screen.findByRole("button", { name: label }));
    expect(db.invoke).not.toHaveBeenCalled();
    const dialog = screen.getByRole("alertdialog");
    fireEvent.click(
      Array.from(dialog.querySelectorAll("button")).find(
        (b) => b.textContent === label,
      )!,
    );
    await vi.waitFor(() =>
      expect(db.invoke).toHaveBeenCalledWith("soc-action", {
        incident_id: "i1",
        action: "acknowledge_scraper_alerts_for_entity",
      }),
    );
  });
});
