import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";
import { renderControl } from "@/test/render-control";

const db = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: db.from,
    auth: { getUser: async () => ({ data: { user: { id: "admin-1" } } }) },
  },
}));
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-toast", () => ({ toast }));

const tone = vi.hoisted(() => ({
  arm: vi.fn(() => true),
  play: vi.fn(),
  close: vi.fn(),
}));
vi.mock("@/lib/admin/alert-tone", () => ({ createAlertTone: () => tone }));

import { aiFailureEvent, incidentEvent } from "@/lib/admin/clinical-safety";
import { ClinicalSafetyDashboard } from "../ClinicalSafetyDashboard";

const none = { data: [], error: null, count: 0 };
const stub = (tables: Record<string, unknown> = {}) => {
  const q = queryStub(
    (table) =>
      tables[table] ??
      (table === "engine_freezes" ? { data: null, error: null } : none),
  );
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
    expect(q.callsOn("ai_operation_logs")).toContainEqual([
      "gte",
      ["created_at", expect.any(String)],
    ]);
    // Nothing has ever written engine_runs, so it is not read as if it had.
    expect(q.callsOn("engine_runs")).toEqual([]);
  });

  it("holds no sound or video element, which the security policy would block", async () => {
    stub({
      soc_incidents: { data: [incident("high")], error: null, count: 1 },
    });
    const { container } = renderControl(<ClinicalSafetyDashboard />);
    await screen.findByText("A high incident");
    expect(container.querySelector("audio, video")).toBeNull();
  });

  it("plays the alert tone once when the sound is turned on, and not before", async () => {
    tone.arm.mockClear();
    tone.play.mockClear();
    stub({
      soc_incidents: { data: [incident("critical")], error: null, count: 1 },
    });
    renderControl(<ClinicalSafetyDashboard />);
    await screen.findByText("A critical incident");
    expect(tone.play).not.toHaveBeenCalled();

    const button = screen.getByRole("button", {
      name: /Critical alert sound: off/,
    });
    fireEvent.click(button);
    expect(tone.arm).toHaveBeenCalledTimes(1);
    // Once for the press. The alert already on screen is not announced again.
    expect(tone.play).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("button", { name: /Critical alert sound: on/ }),
    ).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(
      screen.getByRole("button", { name: /Critical alert sound: on/ }),
    );
    expect(
      screen.getByRole("button", { name: /Critical alert sound: off/ }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(tone.play).toHaveBeenCalledTimes(1);
  });

  it("plays once on the press with two critical incidents open, and says how the sound behaves", async () => {
    tone.play.mockClear();
    stub({
      soc_incidents: {
        data: [
          { ...incident("critical"), id: "c1", title: "First critical" },
          { ...incident("critical"), id: "c2", title: "Second critical" },
        ],
        error: null,
        count: 2,
      },
    });
    renderControl(<ClinicalSafetyDashboard />);
    await screen.findByText("First critical");
    fireEvent.click(
      screen.getByRole("button", { name: /Critical alert sound: off/ }),
    );
    // The two incidents already on screen are not announced one after another.
    expect(tone.play).toHaveBeenCalledTimes(1);
    expect(
      screen.getByText(/plays once for each new critical incident/),
    ).toBeInTheDocument();
  });

  it("leaves the sound off when the browser cannot play it", async () => {
    tone.arm.mockReturnValueOnce(false);
    tone.play.mockClear();
    stub();
    renderControl(<ClinicalSafetyDashboard />);
    fireEvent.click(
      await screen.findByRole("button", { name: /Critical alert sound: off/ }),
    );
    expect(tone.play).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: /Critical alert sound: off/ }),
    ).toBeInTheDocument();
  });

  it("shows no zeros when one read fails", async () => {
    stub({
      soc_incidents: { data: null, error: { message: "timeout" }, count: null },
    });
    renderControl(<ClinicalSafetyDashboard />);
    expect(await screen.findByRole("alert")).toHaveTextContent("timeout");
    expect(screen.queryByText("0")).toBeNull();
  });

  const FREEZE = {
    id: "f1",
    path: "*",
    reason: "Wrong prices from one provider",
    created_at: "2026-12-29T12:00:00Z",
  };
  const freezeForm = async (reason: string, word: string) => {
    fireEvent.change(
      await screen.findByRole("textbox", { name: /Reason for the freeze/ }),
      { target: { value: reason } },
    );
    fireEvent.change(screen.getByRole("textbox", { name: /Type FREEZE ALL/ }), {
      target: { value: word },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Freeze the price syncs" }),
    );
  };
  const writes = (q: ReturnType<typeof stub>, table: string) =>
    q
      .callsOn(table)
      .filter(([method]) => ["upsert", "update", "insert"].includes(method))
      .map(([method, args]) => [method, args[0]]);

  it("says what the freeze stops, and what carries on", async () => {
    stub();
    renderControl(<ClinicalSafetyDashboard />);
    expect(
      await screen.findByText(/Stops every price sync from its next run/),
    ).toHaveTextContent(/clean-up jobs and the AI tools carry on/);
    expect(screen.getByText(/No incident is open/)).toBeInTheDocument();
  });

  it("freezes only with a reason and the typed words, and logs it", async () => {
    toast.mockClear();
    const q = stub({ engine_freezes: { data: [FREEZE], error: null } });
    // The first read finds no freeze, the write answers with its row.
    db.from.mockImplementationOnce(q.from);
    q.queries.length = 0;
    const later = queryStub((table) =>
      table === "engine_freezes" ? { data: null, error: null } : none,
    );
    db.from.mockImplementation(later.from);
    renderControl(<ClinicalSafetyDashboard />);
    await freezeForm("too short", "FREEZE ALL");
    await freezeForm("Wrong prices from one provider", "freeze");
    expect(writes(later, "engine_freezes")).toEqual([]);
    db.from.mockImplementation(q.from);
    await freezeForm("Wrong prices from one provider", "FREEZE ALL");
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: "The price syncs are frozen" }),
      ),
    );
    expect(writes(q, "engine_freezes")).toEqual([
      [
        "upsert",
        expect.objectContaining({
          path: "*",
          active: true,
          created_by: "admin-1",
        }),
      ],
    ]);
    expect(writes(q, "admin_activity_log")).toEqual([
      [
        "insert",
        expect.objectContaining({
          action: "emergency_freeze",
          success: true,
          new_value: { reason: "Wrong prices from one provider" },
        }),
      ],
    ]);
  });

  it("does not call a release done when no row changed", async () => {
    toast.mockClear();
    let released = false;
    const q = queryStub((table, calls) => {
      if (table !== "engine_freezes") return none;
      if (!calls.some(([method]) => method === "update"))
        return { data: FREEZE, error: null };
      released = true;
      return { data: [], error: null };
    });
    db.from.mockImplementation(q.from);
    renderControl(<ClinicalSafetyDashboard />);
    const release = await screen.findByRole("button", { name: "Release" });
    expect(release).toBeDisabled();
    fireEvent.change(
      screen.getByRole("textbox", { name: /Why it can be released/ }),
      { target: { value: "The provider fixed its page" } },
    );
    fireEvent.click(release);
    expect(released).toBe(false);
    fireEvent.click(
      await screen.findByRole("button", { name: "Release the freeze" }),
    );
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "The freeze was not released",
          description:
            "Nothing changed. Sign in again with your two-step code.",
        }),
      ),
    );
    expect(writes(q, "admin_activity_log")).toEqual([
      ["insert", expect.objectContaining({ success: false })],
    ]);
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
