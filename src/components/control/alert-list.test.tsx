import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AlertRow } from "@/api/supabase/alerts.api";
import { renderControl } from "@/test/render-control";

/**
 * Acknowledging an alert goes through the database function
 * admin_acknowledge_alert (migration 20270102120509), which records it. It
 * asks first, it can be undone from the message that confirms it, and an
 * acknowledged alert can be reopened. The browser never updates the table.
 */
const { rpc, from, toast } = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc, from } }));
vi.mock("sonner", () => ({ toast }));

const { AlertList } = await import("./alert-list");

const alert = (extra: Partial<AlertRow> = {}): AlertRow => ({
  id: "a1",
  provider_id: "medichecks",
  alert_type: "below_floor",
  severity: "critical",
  message: "12 tests listed, at least 80 expected",
  current_count: 12,
  previous_count: 85,
  expected_min: 80,
  acknowledged: false,
  created_at: "2026-12-30T09:00:00Z",
  ...extra,
});
const show = (alerts: AlertRow[]) =>
  renderControl(<AlertList alerts={alerts} emptyTitle="No alert is open" />);
const press = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  rpc.mockResolvedValue({ data: true, error: null });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("AlertList", () => {
  it("acknowledges only after the question is answered", async () => {
    show([alert()]);
    await press("Acknowledge");
    expect(rpc).not.toHaveBeenCalled();
    const question = screen.getByRole("alertdialog");
    expect(question.textContent).toContain("Acknowledge this alert?");
    expect(question.textContent).toContain(
      "Press Undo in the message that follows to reopen it.",
    );
    await userEvent.click(
      screen.getAllByRole("button", { name: "Acknowledge" }).at(-1)!,
    );
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith("admin_acknowledge_alert", {
        p_id: "a1",
        p_on: true,
      }),
    );
    // The database function writes the columns and the change log row.
    expect(from).not.toHaveBeenCalled();
  });

  it("offers Undo, which reopens that alert and no other", async () => {
    show([alert(), alert({ id: "a2" })]);
    await userEvent.click(
      screen.getAllByRole("button", { name: "Acknowledge" })[0],
    );
    await userEvent.click(
      screen.getAllByRole("button", { name: "Acknowledge" }).at(-1)!,
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
    const [message, options] = toast.success.mock.calls[0] as [
      string,
      { action: { label: string; onClick: () => void } },
    ];
    expect(message).toBe("Alert acknowledged");
    expect(options.action.label).toBe("Undo");

    rpc.mockClear();
    options.action.onClick();
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith("admin_acknowledge_alert", {
        p_id: "a1",
        p_on: false,
      }),
    );
    expect(rpc).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(toast.success).toHaveBeenLastCalledWith("Alert reopened"),
    );
  });

  it("reopens an acknowledged alert only after the question is answered", async () => {
    show([alert({ acknowledged: true })]);
    expect(screen.queryByRole("button", { name: "Acknowledge" })).toBeNull();
    await press("Reopen");
    expect(rpc).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog").textContent).toContain(
      "It returns to the open list.",
    );
    await userEvent.click(
      screen.getAllByRole("button", { name: "Reopen" }).at(-1)!,
    );
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith("admin_acknowledge_alert", {
        p_id: "a1",
        p_on: false,
      }),
    );
  });

  it("says why when the database refuses, and offers no Undo", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "Two-step sign-in required" },
    });
    show([alert()]);
    await press("Acknowledge");
    await userEvent.click(
      screen.getAllByRole("button", { name: "Acknowledge" }).at(-1)!,
    );
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(toast.error.mock.calls[0][0]).toBe("The alert was not acknowledged");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("shows an alert with no counts, a long name and no provider it knows", () => {
    show([
      alert({
        provider_id: "a-provider-nobody-listed|with—odd characters",
        expected_min: null,
        current_count: null,
        previous_count: null,
        message: "x".repeat(600),
      }),
    ]);
    expect(screen.getByText("x".repeat(600))).toBeTruthy();
    expect(screen.queryByText(/listed now/)).toBeNull();
  });

  it("does not call refused calls listed tests", () => {
    show([
      alert({
        alert_type: "denied_call_burst",
        provider_id: "network:3fa9c2d4e1b0",
        message: "7 refused calls in 15 minutes from one network",
        current_count: 7,
        previous_count: null,
        expected_min: 5,
      }),
    ]);
    expect(screen.getByText("Many refused calls")).toBeTruthy();
    expect(screen.getByText(/^Network 3fa9c2d4e1b0,/)).toBeTruthy();
    expect(screen.queryByText(/listed now/)).toBeNull();
  });

  it("says so when there is no alert", () => {
    show([]);
    expect(screen.getByText("No alert is open")).toBeTruthy();
  });
});
