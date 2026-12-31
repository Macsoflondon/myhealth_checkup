import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderControl } from "@/test/render-control";

const api = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: api.rpc },
}));
vi.mock(
  "@/lib/router-compat",
  async () => (await import("@/test/render-control")).routerStub,
);

import AdminOpsPage from "../AdminOpsPage";
import AdminPerformancePage from "../AdminPerformancePage";

const job = (jobname: string) => ({
  jobname,
  schedule: "5 5 * * *",
  active: true,
  runs_24h: 1,
  failures_24h: 0,
  last_status: "succeeded",
  last_run_at: "2026-12-29T05:05:00Z",
  last_duration_ms: 12,
  avg_duration_ms_24h: "12",
  last_error: null,
});
const stats = (function_name: string, over: object = {}) => ({
  function_name,
  calls: 10,
  failures: 0,
  refused: 0,
  p50_ms: 100,
  p95_ms: 200,
  p99_ms: 300,
  last_called_at: "2026-12-29T12:00:00Z",
  last_failure_at: null,
  last_failure: null,
  last_failure_caller: null,
  ...over,
});
const check = {
  check_id: "cron:broken-job",
  label: "Broken job",
  status: "down",
  detail: "HTTP 401",
  consecutive_failures: 2,
  failing_since: null,
  last_checked_at: "2026-12-29T12:50:00Z",
};
const answers = (over: Record<string, unknown> = {}) => {
  const data: Record<string, unknown> = {
    admin_cron_overview: [job("broken-job"), job("good-job")],
    admin_platform_health: { checks: [check] },
    admin_function_stats: [
      stats("mail", { calls: 3000, failures: 1200, refused: 30 }),
      stats("sync", { calls: 1000, failures: 4 }),
    ],
    mcp_web_vitals_summary: {
      total_samples: 1,
      by_route: [
        {
          route: "/",
          metrics: { CLS: { samples: 9, p75: 0.271, poor_share: 0.5 } },
        },
      ],
    },
    ...over,
  };
  api.rpc.mockImplementation((name: string) =>
    Promise.resolve(
      data[name] === undefined
        ? { data: null, error: { message: `${name} timed out` } }
        : { data: data[name], error: null },
    ),
  );
};

beforeEach(() => {
  api.rpc.mockReset();
  answers();
});

describe("Operations status tab", () => {
  it("shows a job whose work failed as failing though its SQL succeeded", async () => {
    renderControl(<AdminOpsPage />);
    const row = (await screen.findByText("broken-job")).closest("tr")!;
    expect(await within(row).findByText("Failing")).toBeInTheDocument();
    expect(within(row).getByText("HTTP 401")).toBeInTheDocument();
  });

  it("does not call a job working when the health checks cannot be read", async () => {
    answers({ admin_platform_health: undefined });
    renderControl(<AdminOpsPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "admin_platform_health timed out",
    );
    expect(screen.queryByText("Working")).toBeNull();
    expect(screen.getAllByText("Started")).toHaveLength(2);
  });

  it("adds up function calls past 1,000 and keeps refusals apart from failures", async () => {
    renderControl(<AdminOpsPage />);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Server functions" }), {
      button: 0,
    });
    expect(await screen.findByText("4,000")).toBeInTheDocument();
    expect(screen.getByText("1,204")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "See the calls behind it" }),
    ).toHaveAttribute("href", "/control/soc-watch?source=edge-function");
  });
});

describe("Runtime performance tab", () => {
  it("shows layout shift as a score, not as 0", async () => {
    renderControl(<AdminPerformancePage />);
    expect(await screen.findByText("0.271")).toBeInTheDocument();
  });

  it("lists the worst measures, not the busiest pages, and says so", async () => {
    // 50 busy pages with one good and one bad measure each.
    const by_route = Array.from({ length: 50 }, (_, i) => ({
      route: `/page-${i}`,
      metrics: {
        LCP: { samples: 100, p75: 9000, poor_share: i < 30 ? 0.4 : 0 },
        CLS: { samples: 20, p75: 0.3, poor_share: i < 30 ? 0.05 : 0 },
      },
    }));
    answers({ mcp_web_vitals_summary: { total_samples: 6000, by_route } });
    renderControl(<AdminPerformancePage />);
    expect(
      await screen.findByText(/40 measures with the most poor loads/),
    ).toBeInTheDocument();
    await screen.findByText("6,000 measurements");
    expect(screen.getAllByText(/^\/page-/)).toHaveLength(40);
    expect(screen.getAllByText("LCP")).toHaveLength(30);
  });

  it("breaks a tie by the share of poor loads, not by unlike units", async () => {
    answers({
      mcp_web_vitals_summary: {
        total_samples: 210,
        by_route: [
          {
            route: "/slow",
            metrics: { LCP: { samples: 200, p75: 9000, poor_share: 0.05 } },
          },
          {
            route: "/jumpy",
            metrics: { CLS: { samples: 10, p75: 0.4, poor_share: 1 } },
          },
        ],
      },
    });
    renderControl(<AdminPerformancePage />);
    await screen.findByText("/jumpy");
    expect(
      screen.getAllByText(/^\/(jumpy|slow)$/).map((cell) => cell.textContent),
    ).toEqual(["/jumpy", "/slow"]);
  });

  it("asks the database for the chosen period", async () => {
    renderControl(<AdminPerformancePage />);
    await screen.findByText("4,000");
    fireEvent.change(screen.getByLabelText("Period"), {
      target: { value: "168" },
    });
    expect(await screen.findByText("Calls, last 7 days")).toBeInTheDocument();
    expect(api.rpc).toHaveBeenCalledWith("admin_function_stats", {
      p_hours: 168,
    });
  });

  it("shows each failed read as failed, not as an empty table", async () => {
    answers({
      mcp_web_vitals_summary: undefined,
      admin_function_stats: undefined,
    });
    renderControl(<AdminPerformancePage />);
    await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(2));
    expect(screen.queryByText(/No page speed was measured/)).toBeNull();
  });
});
