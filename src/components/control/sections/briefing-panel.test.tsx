import "@testing-library/jest-dom/vitest";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { OsStatusResponse, OsStoredBrief } from "@/lib/os/types";
import { TestProviders } from "@/test/test-providers";
import { BriefingPanel, type BriefingPanelProps } from "./briefing-panel";

vi.mock("@/lib/router-compat", () => ({
  Link: ({ to, children }: { to: string; children: string }) => (
    <a href={to}>{children}</a>
  ),
}));

const NOW = new Date("2026-12-29T12:00:00Z");
const status = (ai_available: boolean, enabled = true): OsStatusResponse => ({
  ai_available,
  checked_at: NOW.toISOString(),
  plugins: [
    {
      plugin_id: "ai_briefing",
      enabled,
      ready: ai_available,
      secrets: [],
      missing_secrets: [],
      missing_config: [],
    },
  ],
});
const stored = (generated_at: string): OsStoredBrief => ({
  facts: [
    {
      id: "clicks.qualified",
      label: "Qualified clicks",
      value: 42,
      unit: "count",
      period: "last 28 days",
      source: "Provider clicks",
    },
  ],
  brief: {
    mode: "ai",
    headline: "Clicks are steady.",
    points: [
      {
        text: "There were 42 qualified clicks.",
        fact_ids: ["clicks.qualified"],
      },
    ],
    dropped: 1,
    model: "claude-sonnet-5-6",
    generated_at,
  },
});

function show(over: Partial<BriefingPanelProps> = {}) {
  const onWrite = vi.fn();
  render(
    <BriefingPanel
      loading={false}
      status={status(true)}
      statusError={null}
      stored={null}
      writing={false}
      problem={null}
      onWrite={onWrite}
      now={NOW}
      windowLabel="last 28 days"
      {...over}
    >
      <p>Rule insight</p>
    </BriefingPanel>,
    { wrapper: TestProviders },
  );
  return onWrite;
}

describe("BriefingPanel", () => {
  it("spends nothing when the page opens, only on a press", async () => {
    const onWrite = show();
    expect(screen.getByText("Rule insight")).toBeInTheDocument();
    expect(screen.getByText(/uses Lovable AI credits/)).toBeInTheDocument();
    expect(onWrite).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "Write a briefing" }),
    );
    // The first press asks and names the cost. Nothing is spent yet.
    expect(onWrite).not.toHaveBeenCalled();
    expect(
      screen.getByRole("alertdialog", { name: "Write a briefing?" }),
    ).toHaveTextContent(/uses Lovable AI credits/);
    await userEvent.click(
      screen.getByRole("button", { name: "Write the briefing" }),
    );
    expect(onWrite).toHaveBeenCalledTimes(1);
  });

  it("shows a recent briefing with the figures it was written from", () => {
    const onWrite = show({ stored: stored("2026-12-29T06:30:00Z") });
    expect(screen.getByText("Clicks are steady.")).toBeInTheDocument();
    expect(
      screen.getByText(/Qualified clicks: 42 \(last 28 days\)/),
    ).toBeInTheDocument();
    expect(screen.queryByText("Rule insight")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Write a new one" }),
    ).toBeEnabled();
    expect(onWrite).not.toHaveBeenCalled();
  });

  it("returns to the rule-based insights after 6 hours", () => {
    show({ stored: stored("2026-12-29T05:59:00Z") });
    expect(screen.queryByText("Clicks are steady.")).toBeNull();
    expect(screen.getByText("Rule insight")).toBeInTheDocument();
    expect(
      screen.getByText(/The last briefing is from 29 Dec/),
    ).toBeInTheDocument();
  });

  it("says when a press gave the last briefing back", () => {
    const at = "2026-12-29T11:55:00Z";
    show({ stored: stored(at), repeatedFrom: at });
    expect(screen.getByRole("status")).toHaveTextContent(
      "The briefing from 11:55 is less than 10 minutes old, so no new one was written.",
    );
  });

  it("says why there is no briefing", () => {
    show({ problem: "The AI account is out of credits" });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "No briefing was written. The AI account is out of credits.",
    );
    expect(screen.getByText("Rule insight")).toBeInTheDocument();
  });

  it("does not wait for the plugin status to show what is ready", () => {
    show({ status: undefined, stored: stored("2026-12-29T06:30:00Z") });
    expect(screen.getByText("Clicks are steady.")).toBeInTheDocument();
    show({ status: undefined });
    expect(screen.getByText("Rule insight")).toBeInTheDocument();
    expect(screen.getByText(/Checking whether a briefing/)).toBeInTheDocument();
    // It does not say the key is missing before it knows.
    expect(screen.queryByText(/no working key/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Open plugins" })).toBeNull();
  });

  it("offers no button without a working key, or when turned off", () => {
    show({ status: status(false) });
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("link", { name: "Open plugins" })).toHaveAttribute(
      "href",
      "/control/plugins",
    );
    show({ status: status(false, false) });
    expect(screen.getByText(/turned off in Plugins/)).toBeInTheDocument();
  });
});
