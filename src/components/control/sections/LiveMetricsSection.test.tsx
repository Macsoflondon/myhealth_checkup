import { act, screen } from "@testing-library/react";
import { focusManager } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderControl } from "@/test/render-control";

const api = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: api.rpc },
}));

import { CALL_LOG_HINT } from "@/lib/admin/function-call-logs";
import LiveMetricsSection from "./LiveMetricsSection";

const metrics = (measured_at: string, provider_clicks: number) => ({
  data: {
    since: "2026-12-29T12:00:00Z",
    measured_at,
    provider_clicks,
    function_calls: 21,
    function_failures: 0,
    function_refusals: 2,
    limited_requests: 40,
    limited_callers: 7,
    csp_reports: 0,
    audit_events: 0,
  },
  error: null,
});
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  api.rpc.mockReset();
});
afterEach(() => {
  focusManager.setFocused(undefined);
  vi.useRealTimers();
});

describe("Live metrics tab", () => {
  it("refreshes every 30 seconds and shows when it last did", async () => {
    api.rpc
      .mockResolvedValueOnce(metrics("2026-12-29T13:00:00Z", 3))
      .mockResolvedValue(metrics("2026-12-29T13:00:30Z", 4));
    renderControl(<LiveMetricsSection />);
    await pass(10);
    expect(screen.getByText("13:00:00")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    // The database counts by the rule of the Clicks section (20261231224601).
    expect(
      screen.getByText("Automated clicks and page sweeps left out"),
    ).toBeInTheDocument();
    // A visitor's limit and the limit for everybody both count one request.
    expect(screen.getByText(/count towards several limits/)).toBeTruthy();
    expect(screen.queryByText(/callers?$/)).toBeNull();
    // The failures tile says how many functions it can speak for.
    expect(screen.getByText(CALL_LOG_HINT)).toBeInTheDocument();
    await pass(30_010);
    expect(api.rpc).toHaveBeenCalledTimes(2);
    expect(screen.getByText("13:00:30")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
  });

  it("stops while the tab is hidden and catches up when it is seen again", async () => {
    api.rpc.mockResolvedValue(metrics("2026-12-29T13:00:00Z", 3));
    renderControl(<LiveMetricsSection />);
    await pass(10);
    focusManager.setFocused(false);
    await pass(300_000);
    expect(api.rpc).toHaveBeenCalledTimes(1);
    act(() => focusManager.setFocused(true));
    await pass(10);
    expect(api.rpc).toHaveBeenCalledTimes(2);
  });

  it("says when a refresh failed and keeps the older figures", async () => {
    api.rpc
      .mockResolvedValueOnce(metrics("2026-12-29T13:00:00Z", 3))
      .mockResolvedValue({ data: null, error: { message: "timeout" } });
    renderControl(<LiveMetricsSection />);
    await pass(10);
    await pass(30_010);
    expect(screen.getByRole("alert")).toHaveTextContent(
      /The refresh at .* failed, so these figures are from .*timeout/,
    );
    expect(screen.getByText("3")).toBeInTheDocument();
  });

  it("shows no zeros when the first read fails", async () => {
    api.rpc.mockResolvedValue({ data: null, error: { message: "timeout" } });
    renderControl(<LiveMetricsSection />);
    await pass(10);
    expect(screen.getByRole("alert")).toHaveTextContent("could not be loaded");
    expect(screen.queryByText("0")).toBeNull();
  });
});
