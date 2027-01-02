import { act, screen } from "@testing-library/react";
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

import { HealthLine } from "../health-line";
import OverviewSection from "./OverviewSection";

const now = () => new Date().toISOString();
const figures = (high: number) => ({
  measured_at: now(),
  checks: [
    {
      check_id: "site:a",
      label: "Public site",
      status: "ok",
      detail: null,
      consecutive_failures: 0,
      failing_since: null,
      last_checked_at: now(),
    },
  ],
  incidents: { critical: 0, high, medium: 0, low: 0 },
  open_alerts: 0,
  catalogue: {
    listed_tests: 739,
    providers: 9,
    master_tests: 493,
    provider_links: 520,
  },
  price_syncs: { runs: 60, failed: 0, partial: 0, last_started_at: now() },
});
const answers = (health: unknown, syncs: unknown) =>
  api.rpc.mockImplementation((name: string) =>
    Promise.resolve(name === "admin_platform_health" ? health : syncs),
  );
const ok = (data: unknown) => ({ data, error: null });

beforeEach(() => api.rpc.mockReset());

describe("Platform health tab", () => {
  it("falls below 100 for an open high incident and says why", async () => {
    answers(ok(figures(1)), ok([]));
    renderControl(<OverviewSection />);
    expect(await screen.findByText("80")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "1 high incident open" }),
    ).toHaveAttribute("href", "/control/soc-watch?tab=incidents");
    expect(screen.getByText("739")).toBeInTheDocument();
  });

  it("says everything passes only when it was all read", async () => {
    answers(ok(figures(0)), ok([]));
    renderControl(<OverviewSection />);
    expect(await screen.findByText("100")).toBeInTheDocument();
    expect(screen.getByText(/no incident is open/)).toBeInTheDocument();
  });

  it.each([
    [
      "the health figures",
      { data: null, error: { message: "timeout" } },
      ok([]),
    ],
    [
      "the sync status",
      ok(figures(0)),
      { data: null, error: { message: "timeout" } },
    ],
  ])("shows no score when %s cannot be read", async (_, health, syncs) => {
    answers(health, syncs);
    renderControl(<OverviewSection />);
    expect(await screen.findByRole("alert")).toHaveTextContent("timeout");
    expect(screen.queryByText("/100")).toBeNull();
    expect(screen.queryByText("739")).toBeNull();
  });

  it("does not show a green Pass now when the checks have stopped", async () => {
    const health = figures(0);
    const old = new Date(Date.now() - 3 * 3_600_000).toISOString();
    answers(
      ok({
        ...health,
        checks: [{ ...health.checks[0], last_checked_at: old }],
      }),
      ok([]),
    );
    renderControl(<OverviewSection />);
    const value = await screen.findByText("1 of 1");
    expect(value.className).not.toMatch(/emerald/);
    expect(screen.queryByText("Pass now")).toBeNull();
    expect(screen.getByText(/^Passed as of /)).toBeInTheDocument();
  });

  it("shows Pass now in green while they run", async () => {
    answers(ok(figures(0)), ok([]));
    renderControl(<OverviewSection />);
    expect((await screen.findByText("1 of 1")).className).toMatch(/emerald/);
    expect(screen.getByText("Pass now")).toBeInTheDocument();
  });

  it("says how many master tests have a listed test", async () => {
    const health = figures(0);
    answers(
      ok({
        ...health,
        catalogue: {
          listed_tests: 765,
          providers: 9,
          master_tests: 750,
          provider_links: 765,
          master_tests_linked: 672,
        },
      }),
      ok([]),
    );
    renderControl(<OverviewSection />);
    expect(
      await screen.findByText("672 have a listed test, 78 have none"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/links to/)).toBeNull();
  });

  it("counts links in use when the database does not say how many master tests have one", async () => {
    answers(ok(figures(0)), ok([]));
    renderControl(<OverviewSection />);
    expect(
      await screen.findByText("520 links to listed tests"),
    ).toBeInTheDocument();
  });

  it("says a database without the new function is not ready yet", async () => {
    answers(
      { data: null, error: { message: "not found", code: "PGRST202" } },
      ok([]),
    );
    renderControl(<OverviewSection />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Not available yet",
    );
  });
});

describe("Platform health on the Command centre", () => {
  it("gives the score and what costs it most", async () => {
    answers(ok(figures(1)), ok([]));
    renderControl(<HealthLine />);
    expect(await screen.findByText("80 of 100")).toBeInTheDocument();
    expect(screen.getByText("1 high incident open.")).toBeInTheDocument();
  });

  it("is not known when a read failed", async () => {
    answers(ok(figures(0)), { data: null, error: { message: "timeout" } });
    renderControl(<HealthLine />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Not known. timeout",
    );
    expect(screen.queryByText(/of 100/)).toBeNull();
  });

  it("says so when a later refresh failed and the score is an older one", async () => {
    answers(ok(figures(1)), ok([]));
    const { client } = renderControl(<HealthLine />);
    expect(await screen.findByText("80 of 100")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();

    answers({ data: null, error: { message: "timeout" } }, ok([]));
    await act(async () => {
      await client.refetchQueries();
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /The last refresh failed, so this is from \d\d:\d\d\. timeout/,
    );
    expect(screen.getByText("80 of 100")).toBeInTheDocument();
  });
});
