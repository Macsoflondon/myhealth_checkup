import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderControl } from "@/test/render-control";

const api = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: api.rpc },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { ErasePersonPanel } from "./ErasePersonPanel";

const answer = (over: Record<string, unknown> = {}) => ({
  data: {
    held: { newsletter_subscribers: 1, landing_signups: 2 },
    account: "none",
    alert_recipient: false,
    ...over,
  },
  error: null,
});
const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const look = (email: string) => {
  type(/^Email address/, email);
  fireEvent.click(screen.getByRole("button", { name: "Find what we hold" }));
};

beforeEach(() => api.rpc.mockReset());

describe("Erase a person's data", () => {
  it("looks first, then erases the address that was looked up", async () => {
    api.rpc.mockResolvedValue(answer());
    renderControl(<ErasePersonPanel />);
    look(" person@example.test ");
    expect(await screen.findByText("Newsletter address: 1")).toBeTruthy();
    expect(screen.getByText("Landing page sign-ups: 2")).toBeTruthy();
    expect(api.rpc).toHaveBeenCalledWith("admin_person_data", {
      p_email: "person@example.test",
      p_session: "",
    });
    type(/^Reason/, "Asked for in writing");
    fireEvent.click(screen.getByRole("button", { name: "Erase" }));
    expect(api.rpc).toHaveBeenCalledTimes(1);
    fireEvent.click(
      (await screen.findAllByRole("button", { name: "Erase" })).at(-1)!,
    );
    await waitFor(() =>
      expect(api.rpc).toHaveBeenCalledWith("admin_erase_person", {
        p_email: "person@example.test",
        p_session: "",
        p_reason: "Asked for in writing",
      }),
    );
    // Nothing of the person stays on the screen.
    await waitFor(() =>
      expect(screen.queryByText("Newsletter address: 1")).toBeNull(),
    );
    expect(screen.getByLabelText<HTMLInputElement>(/^Email/).value).toBe("");
    expect(screen.getByText("Erased. Nothing listed is left.")).toBeTruthy();
  });

  it("says so while uploaded files are still to be deleted", async () => {
    api.rpc.mockResolvedValueOnce(answer({ account: "member" }));
    renderControl(<ErasePersonPanel />);
    look("person@example.test");
    await screen.findByText("Newsletter address: 1");
    type(/^Reason/, "Asked for in writing");
    fireEvent.click(screen.getByRole("button", { name: "Erase" }));
    api.rpc.mockResolvedValueOnce(
      answer({ account: "member", files_waiting: 2 }),
    );
    fireEvent.click(
      (await screen.findAllByRole("button", { name: "Erase" })).at(-1)!,
    );
    expect(
      await screen.findByText(/^Erased, but for 2 uploaded files\./),
    ).toBeTruthy();
    expect(screen.queryByText(/Nothing listed is left/)).toBeNull();
    // It goes when the next person is looked up.
    type(/^Email address/, "other@example.test");
    expect(screen.queryByText(/uploaded files/)).toBeNull();
  });

  it("Enter in the form asks for nothing while nothing is typed, and once while it looks", async () => {
    renderControl(<ErasePersonPanel />);
    const form = screen.getByLabelText(/^Email address/).closest("form")!;
    fireEvent.submit(form);
    expect(api.rpc).not.toHaveBeenCalled();
    // The answer is held back, so the first look is still running.
    let release!: (value: unknown) => void;
    api.rpc.mockReturnValue(new Promise((resolve) => (release = resolve)));
    type(/^Email address/, "person@example.test");
    fireEvent.submit(form);
    await waitFor(() => expect(api.rpc).toHaveBeenCalledTimes(1));
    await screen.findByRole("button", { name: "Looking" });
    fireEvent.submit(form);
    expect(api.rpc).toHaveBeenCalledTimes(1);
    release(answer());
    expect(await screen.findByText("Newsletter address: 1")).toBeTruthy();
  });

  it("typing another address takes the counts and the button away", async () => {
    api.rpc.mockResolvedValue(answer());
    renderControl(<ErasePersonPanel />);
    look("person@example.test");
    await screen.findByText("Newsletter address: 1");
    type(/^Email address/, "other@example.test");
    expect(screen.queryByText("Newsletter address: 1")).toBeNull();
    expect(screen.queryByRole("button", { name: "Erase" })).toBeNull();
  });

  it("offers no erasure where nothing can be erased, and says why", async () => {
    api.rpc.mockResolvedValue(
      answer({ held: {}, account: "staff", alert_recipient: true }),
    );
    renderControl(<ErasePersonPanel />);
    look("admin@example.test");
    expect(await screen.findByText(/^Nothing that can be erased/)).toBeTruthy();
    expect(screen.getByText(/That account stays/)).toBeTruthy();
    expect(screen.getByText(/receives alerts/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Erase" })).toBeNull();
  });

  it("a read that failed is not shown as nothing held", async () => {
    api.rpc.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "relation secret_table" },
    });
    renderControl(<ErasePersonPanel />);
    look("person@example.test");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/^Not read\./);
    expect(alert.textContent).not.toContain("secret_table");
    expect(screen.queryByText(/^Nothing that can be erased/)).toBeNull();
  });
});
