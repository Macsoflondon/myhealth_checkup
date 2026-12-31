import { fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toReadError } from "@/lib/admin/read-error";
import { renderControl } from "@/test/render-control";

const api = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: api.rpc },
}));

import ComplaintsSection from "./ComplaintsSection";

const complaint = (over: Record<string, unknown> = {}) => ({
  id: "c1",
  reference: "MHC-AAA-1111",
  category: "data_protection",
  name: "A Consumer",
  email: "consumer@example.test",
  provider_name: "Medichecks",
  order_ref: "ORD-77",
  message: "Please delete what you hold.\nI have a thyroid condition.",
  consent_given_at: "2026-12-30T10:15:00Z",
  notified_at: "2026-12-30T10:15:02Z",
  acknowledged_at: "2026-12-30T10:15:01Z",
  first_seen_at: "2026-12-30T11:00:00Z",
  created_at: "2026-12-30T10:15:00Z",
  ...over,
});
const list = (rows: unknown[], counts: Record<string, number> = {}) => ({
  data: {
    total: rows.length,
    not_notified: 0,
    not_acknowledged: 0,
    untold: 0,
    ...counts,
    rows,
  },
  error: null,
});

beforeEach(() => api.rpc.mockReset());

describe("Complaints section", () => {
  it("reads through the admin function and shows a complaint in plain words", async () => {
    api.rpc.mockResolvedValue(list([complaint()]));
    renderControl(<ComplaintsSection />);
    expect(await screen.findByText("Data protection request")).toBeTruthy();
    expect(api.rpc).toHaveBeenCalledWith("admin_consumer_complaints", {
      p_limit: 100,
    });
    expect(screen.getByText("MHC-AAA-1111")).toBeTruthy();
    // UK time, with the year.
    expect(screen.getByText("Received 30 Dec 2026, 10:15")).toBeTruthy();
    expect(
      screen.getByText("Emailed to support 30 Dec 2026, 10:15"),
    ).toBeTruthy();
    expect(
      screen.getByText("Acknowledged by email 30 Dec 2026, 10:15"),
    ).toBeTruthy();
    expect(screen.queryByText("New")).toBeNull();
    // A reply opens with the reference in its subject.
    expect(
      screen
        .getByRole("link", { name: "consumer@example.test" })
        .getAttribute("href"),
    ).toBe(
      "mailto:consumer@example.test?subject=Your%20message%20to%20YourHealth%20Checkup%20(reference%20MHC-AAA-1111)",
    );
  });

  it("an address cannot add a recipient or text to the admin's reply", async () => {
    const typed = "a?bcc=other%40example.test&body=Pay@example.test";
    api.rpc.mockResolvedValue(list([complaint({ email: typed })]));
    renderControl(<ComplaintsSection />);
    const href = (
      await screen.findByRole("link", { name: typed })
    ).getAttribute("href")!;
    // One recipient, and the only field is the subject.
    const link = new URL(href);
    expect(decodeURIComponent(link.pathname)).toBe(typed);
    expect([...link.searchParams.keys()]).toEqual(["subject"]);
    expect(
      href.startsWith("mailto:a%3Fbcc%3Dother%2540example.test%26body"),
    ).toBe(true);
  });

  it("never offers a person's words for translation", async () => {
    api.rpc.mockResolvedValue(list([complaint()]));
    renderControl(<ComplaintsSection />);
    const message = await screen.findByText(/I have a thyroid condition/);
    expect(message.getAttribute("data-no-translate")).toBe("true");
    for (const typed of ["A Consumer", "Provider: Medichecks"])
      expect(
        screen
          .getByText(new RegExp(typed))
          .closest("[data-no-translate='true']"),
      ).not.toBeNull();
  });

  it("marks a complaint no email carried and nobody has seen", async () => {
    api.rpc.mockResolvedValue(
      list(
        [
          complaint({
            notified_at: null,
            acknowledged_at: null,
            first_seen_at: null,
          }),
        ],
        { not_notified: 1, not_acknowledged: 1, untold: 1 },
      ),
    );
    renderControl(<ComplaintsSection />);
    expect(await screen.findByText("New")).toBeTruthy();
    const card = within(screen.getByRole("listitem"));
    expect(card.getByText("Not emailed to support")).toBeTruthy();
    expect(
      card.getByText("No acknowledgement sent: reply by hand"),
    ).toBeTruthy();
  });

  it("shows the database's totals, not the number of rows listed", async () => {
    api.rpc.mockResolvedValue(
      list([complaint()], {
        total: 1234,
        not_notified: 7,
        not_acknowledged: 9,
        untold: 3,
      }),
    );
    renderControl(<ComplaintsSection />);
    expect(await screen.findByText("1,234")).toBeTruthy();
    expect(screen.getByText("7")).toBeTruthy();
    expect(screen.getByText("9")).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.getByText(/1 of 1,234 kept are listed\./)).toBeTruthy();
    // More can be asked for, up to what the function gives.
    fireEvent.click(screen.getByRole("button", { name: "List up to 500" }));
    await screen.findByText(/This screen lists 500 at most/);
    expect(api.rpc).toHaveBeenLastCalledWith("admin_consumer_complaints", {
      p_limit: 500,
    });
  });

  it("says so when nothing is kept, and when the read fails", async () => {
    api.rpc.mockResolvedValue(list([]));
    const empty = renderControl(<ComplaintsSection />);
    expect(
      await screen.findByText(/Nothing has come through the complaints form/),
    ).toBeTruthy();
    expect(screen.getAllByText("0")).toHaveLength(4);
    empty.unmount();

    const refused = { message: "permission denied", code: "42501" };
    api.rpc.mockResolvedValue({ data: null, error: refused });
    renderControl(<ComplaintsSection />);
    const alert = await screen.findByRole("alert");
    // The shared helper's sentence for a refused read, never the database's.
    expect(alert.textContent).toContain(
      `The complaints could not be loaded. ${toReadError(refused).message}`,
    );
    expect(toReadError(refused).message).toMatch(/Sign in again/);
    expect(alert.textContent).not.toContain("permission denied");
    // A failed read shows no figure at all.
    expect(screen.queryByText("0")).toBeNull();
  });
});
