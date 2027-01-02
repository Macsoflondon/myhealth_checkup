// Alert routing must show what 23/12/2026 hid: alert types that reach nobody,
// and what really happened to each alert email.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { testAlertResult } from "@/lib/admin/alert-test.server";

const list = vi.fn();
const allowedAddresses = vi.fn();
const create = vi.fn();
const update = vi.fn();
const toggle = vi.fn();
const remove = vi.fn();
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
  alertRecipientsApi: {
    list,
    allowedAddresses,
    create,
    update,
    toggle,
    remove,
  },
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
  allowedAddresses.mockResolvedValue({
    data: [
      { email: "owner@example.test", in_use: true },
      { email: "second@example.test", in_use: false },
    ],
    error: null,
  });
  create.mockResolvedValue({ data: null, error: null });
  update.mockResolvedValue({ data: null, error: null });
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

  it("asks before it silences the only recipient, and says what that means", async () => {
    toggle.mockResolvedValue({ data: null, error: null });
    show();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Turn off alerts to owner@example.test",
      }),
    );
    expect(toggle).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "No one else receives alerts, so nobody is told when something fails.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(toggle).toHaveBeenCalledWith("1", false));
  });

  it("says in the edit form what saving would leave unsent", async () => {
    show();
    await userEvent.click(
      await screen.findByRole("button", { name: "Edit owner@example.test" }),
    );
    expect(screen.queryByText(/After this, no one receives/)).toBeNull();
    await userEvent.click(
      screen.getByRole("checkbox", { name: /Scheduled job failed/ }),
    );
    expect(screen.getByText(/After this, no one receives/)).toHaveTextContent(
      "After this, no one receives Scheduled job failed.",
    );
  });

  it("removes a recipient only after the question is answered", async () => {
    remove.mockResolvedValue({ data: null, error: null });
    show();
    await userEvent.click(
      await screen.findByRole("button", { name: "Remove owner@example.test" }),
    );
    expect(remove).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() =>
      expect(remove).toHaveBeenCalledWith("1", "owner@example.test"),
    );
  });

  it("names the alert types in words", async () => {
    show();
    expect(await screen.findByText("Scheduled job failed")).toBeTruthy();
    expect(screen.queryByText("cron_failure")).toBeNull();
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
    expect(
      await screen.findByText(/The recipients could not be loaded\. down/),
    ).toBeTruthy();
    expect(screen.queryByText(/No one receives/)).toBeNull();
    // Not known is not none.
    expect(screen.queryByText(/\(0\)/)).toBeNull();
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

// The database refuses an address that is not on its allow list (migration
// 20270102130506), so the form offers the allowed addresses and nothing else.
describe("AdminAlertRoutingPage: who can be a recipient", () => {
  const openAdd = async () => {
    show();
    await screen.findByText("owner@example.test");
    await userEvent.click(
      screen.getByRole("button", { name: /Add recipient/ }),
    );
    return screen.getByLabelText("Email") as HTMLSelectElement;
  };
  const options = (select: HTMLSelectElement) =>
    [...select.options].map((option) => option.value);

  it("offers only allowed addresses that are not recipients yet", async () => {
    const select = await openAdd();
    expect(select.tagName).toBe("SELECT");
    expect(options(select)).toEqual(["", "second@example.test"]);
    expect(
      screen.getByText(
        "An address that is not listed here needs a database change before it can receive alerts.",
      ),
    ).toBeTruthy();
  });

  it("adds the chosen address", async () => {
    const select = await openAdd();
    await userEvent.selectOptions(select, "second@example.test");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        email: "second@example.test",
        label: "",
        alert_types: [...DEFAULT_ALERT_TYPES],
        enabled: true,
      }),
    );
  });

  it("does not add a recipient until an address is chosen", async () => {
    await openAdd();
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(
      await screen.findByText("Choose an address from the list."),
    ).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
  });

  it("says that another address needs a database change when each allowed one is in use", async () => {
    allowedAddresses.mockResolvedValue({
      data: [{ email: "owner@example.test", in_use: true }],
      error: null,
    });
    const select = await openAdd();
    expect(select.disabled).toBe(true);
    expect(
      screen.getByText(
        "Each allowed address is a recipient already. Another address needs a database change before it can receive alerts.",
      ),
    ).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Add" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("says so when the allowed addresses cannot be read, and adds nothing", async () => {
    allowedAddresses.mockResolvedValue({
      data: [],
      error: new Error("denied"),
    });
    const select = await openAdd();
    expect(select.disabled).toBe(true);
    expect(
      screen.getByText(
        "The allowed addresses could not be loaded. Reload the page to try again.",
      ),
    ).toBeTruthy();
  });

  it("keeps a recipient's own address when it is edited, and drops a type that is no longer sent", async () => {
    list.mockResolvedValue({
      data: [recipient(["system_down", "price_drop"])],
      error: null,
    });
    show();
    await userEvent.click(
      await screen.findByRole("button", { name: "Edit owner@example.test" }),
    );
    const select = screen.getByLabelText("Email") as HTMLSelectElement;
    expect(options(select)).toEqual([
      "",
      "owner@example.test",
      "second@example.test",
    ]);
    expect(select.value).toBe("owner@example.test");
    expect(
      screen.getByText(
        /price_drop is no longer sent\. Saving removes it from this recipient\./,
      ),
    ).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith("1", {
        email: "owner@example.test",
        label: "",
        alert_types: ["system_down"],
        enabled: true,
      }),
    );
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
