import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";
import { renderControl } from "@/test/render-control";

const db = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: db.from },
}));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: null }) }));

import { aiFailureEvent, incidentEvent } from "@/lib/admin/clinical-safety";
import { ClinicalSafetyDashboard } from "../ClinicalSafetyDashboard";

const none = { data: [], error: null, count: 0 };
const stub = (tables: Record<string, unknown> = {}) => {
  const q = queryStub((table) => tables[table] ?? none);
  db.from.mockImplementation(q.from);
  return q;
};
const incident = (severity: string) => ({
  id: severity,
  severity,
  title: `A ${severity} incident`,
  summary: null,
  last_seen_at: "2026-12-29T12:00:00Z",
});
const countOf = (severity: string) =>
  within(
    screen.getByRole("button", {
      name: new RegExp(`^${severity}\\s*\\d+$`, "i"),
    }),
  );

beforeEach(() => db.from.mockReset());

describe("Clinical safety tab", () => {
  it("asks only for incidents that are open, and for a week of failures", async () => {
    const q = stub({
      soc_incidents: { data: [incident("high")], error: null, count: 1 },
    });
    renderControl(<ClinicalSafetyDashboard />);
    expect(await screen.findByText("A high incident")).toBeInTheDocument();
    expect(countOf("high").getByText("1")).toBeInTheDocument();
    expect(countOf("critical").getByText("0")).toBeInTheDocument();
    expect(q.callsOn("soc_incidents")).toContainEqual([
      "in",
      ["status", ["open", "acknowledged"]],
    ]);
    for (const [table, column] of [
      ["ai_operation_logs", "created_at"],
      ["engine_runs", "started_at"],
    ])
      expect(q.callsOn(table)).toContainEqual([
        "gte",
        [column, expect.any(String)],
      ]);
  });

  it("shows no zeros when one read fails", async () => {
    stub({
      soc_incidents: { data: null, error: { message: "timeout" }, count: null },
    });
    renderControl(<ClinicalSafetyDashboard />);
    expect(await screen.findByRole("alert")).toHaveTextContent("timeout");
    expect(screen.queryByText("0")).toBeNull();
  });

  it("says the freeze does not stop syncs, jobs or functions", async () => {
    stub();
    renderControl(<ClinicalSafetyDashboard />);
    expect(
      await screen.findByText(/keep running and keep writing/),
    ).toBeInTheDocument();
    expect(screen.getByText(/No incident is open/)).toBeInTheDocument();
  });
});

describe("severity", () => {
  const ai = (error_type: string, metadata: unknown = {}) =>
    aiFailureEvent({
      id: "1",
      job_type: "ai-human-context",
      model: "claude-haiku-5-5",
      error_type,
      error_message: null,
      metadata,
      created_at: "2026-12-29T12:00:00Z",
    }).severity;

  it("rates an AI failure by its cause", () => {
    expect(ai("ai_fallback_used", { failure: "out_of_credits" })).toBe("high");
    expect(ai("ai_not_configured")).toBe("high");
    expect(ai("ai_fallback_used", { failure: "refused" })).toBe("low");
    expect(ai("ai_fallback_used", { failure: "timeout" })).toBe("medium");
    expect(ai("generation_error", null)).toBe("medium");
  });

  it("does not lose an incident with a severity it does not know", () => {
    expect(incidentEvent(incident("info")).severity).toBe("low");
  });
});
