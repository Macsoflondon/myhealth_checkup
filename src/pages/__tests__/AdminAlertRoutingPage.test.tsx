// Alert routing must show what 23/12/2026 hid: alert types that reach nobody,
// and what really happened to each alert email.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { testAlertResult } from "@/lib/admin/alert-test.server";

const list = vi.fn();
const recent = vi.fn();
const send = vi.fn();
vi.mock("@tanstack/react-start", async (original) => ({
  ...(await original<typeof import("@tanstack/react-start")>()),
  useServerFn: () => send,
}));
vi.mock("@/lib/admin/alert-test.functions", () => ({
  sendRecipientTestAlert: vi.fn(),
}));
vi.mock("@/api/supabase/alertRecipients.api", async () => ({
  ...(await vi.importActual<typeof import("@/lib/admin/alert-types")>(
    "@/lib/admin/alert-types",
  )),
  alertRecipientsApi: { list },
}));
vi.mock("@/api/supabase/alertDeliveries.api", () => ({
  alertDeliveriesApi: { recent },
}));

const { default: AdminAlertRoutingPage } =
  await import("../AdminAlertRoutingPage");
const { DEFAULT_ALERT_TYPES } = await import("@/lib/admin/alert-types");

const recipient = (alert_types: string[], enabled = true) => ({
  id: "1",
  email: "owner@example.test",
  label: null,
  alert_types,
  enabled,
  created_at: "2026-12-29T08:00:00Z",
  updated_at: "2026-12-29T08:00:00Z",
});
const show = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <AdminAlertRoutingPage />
    </QueryClientProvider>,
  );

beforeEach(() => {
  list.mockResolvedValue({
    data: [recipient([...DEFAULT_ALERT_TYPES])],
    error: null,
  });
  recent.mockResolvedValue({ data: [], error: null });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("AdminAlertRoutingPage", () => {
  it("sends a test email only after the question is answered", async () => {
    send.mockResolvedValue({ ok: true, message: "Sent" });
    show();
    await userEvent.click(
      await screen.findByRole("button", { name: /Send test/ }),
    );
    expect(send).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "One real email goes to this address now",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Send the test email" }),
    );
    await waitFor(() =>
      expect(send).toHaveBeenCalledWith({ data: { recipientId: "1" } }),
    );
  });

  it("warns about every type that reaches nobody", async () => {
    list.mockResolvedValue({
      data: [recipient(["system_down", "system_recovered"])],
      error: null,
    });
    show();
    const warning = await screen.findByRole("alert");
    expect(warning.textContent).toContain(
      "No one receives 4 of the 6 alert types",
    );
    expect(warning.textContent).toContain(
      "Scheduled job failed, Access rule check failed, Backup restore failed, Security incident opened",
    );
  });

  it("does not warn when every type is received, or when the list failed to load", async () => {
    show();
    await screen.findByText("owner@example.test");
    expect(screen.queryByRole("alert")).toBeNull();
    cleanup();
    list.mockResolvedValue({ data: null, error: new Error("down") });
    show();
    await screen.findByText("The recipients could not be loaded.");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the real outcome and reason of each alert email", async () => {
    recent.mockResolvedValue({
      data: [
        {
          id: "a",
          created_at: "2026-12-23T12:30:08Z",
          alert_type: "soc_incident_opened",
          subject: "[MHC] Anomaly",
          outcome: "no_recipient",
          recipients: 0,
          sender: null,
          error: "No one is set to receive soc_incident_opened alerts.",
        },
      ],
      error: null,
    });
    show();
    expect(await screen.findByText("No recipient")).toBeTruthy();
    expect(
      screen.getByText("No one is set to receive soc_incident_opened alerts."),
    ).toBeTruthy();
    expect(screen.getByText("23/12/2026, 12:30")).toBeTruthy();
  });

  it("says so when the list of alert emails cannot be read", async () => {
    recent.mockResolvedValue({ data: null, error: new Error("denied") });
    show();
    // The reason is shown, and the read can be tried again.
    expect(
      await screen.findByText(
        /The list of alert emails could not be loaded\. denied/,
      ),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});

describe("testAlertResult", () => {
  it("never calls a refused or unrouted test sent", () => {
    expect(
      testAlertResult(200, { sent: 1, from_test_address: true }, "a@b.test"),
    ).toEqual({
      ok: true,
      sent: 1,
      message:
        "The email service accepted the test for a@b.test. It left from Resend's test address.",
    });
    expect(
      testAlertResult(
        502,
        { sent: 0, error: "HTTP 403 not your address" },
        "a@b.test",
      ),
    ).toEqual({
      ok: false,
      sent: 0,
      message: "The test was not sent. HTTP 403 not your address",
    });
    expect(testAlertResult(500, null, "a@b.test").message).toBe(
      "The test was not sent. The alert sender answered 500.",
    );
    expect(testAlertResult(200, { sent: 0 }, "a@b.test").ok).toBe(false);
  });
});
