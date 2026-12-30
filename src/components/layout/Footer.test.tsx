import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Footer from "./Footer";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke } },
}));
vi.mock("@/lib/router-compat", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));

const typeEmail = (value: string) =>
  fireEvent.change(screen.getByLabelText("Email address"), {
    target: { value },
  });
const subscribe = () =>
  fireEvent.click(screen.getByRole("button", { name: "Subscribe" }));

describe("Footer", () => {
  beforeEach(() => {
    invoke.mockReset().mockResolvedValue({ data: { ok: true }, error: null });
  });

  it("says what a subscriber is sent and links the privacy policy beside the field", () => {
    render(<Footer />);
    expect(
      screen.getByText(/we email you about new tests and providers/),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "How we use your email" }),
    ).toHaveProperty("pathname", "/privacy-policy");
  });

  it("keeps a refusal on screen, announced, until the next keystroke", async () => {
    invoke.mockResolvedValue({
      data: { error: "Too many requests. Please try again later." },
      error: null,
    });
    render(<Footer />);
    typeEmail("reader@example.test");
    subscribe();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "Too many requests. Please try again later.",
    );
    // It used to disappear after three seconds.
    await new Promise((resolve) => setTimeout(resolve, 3200));
    expect(screen.getByRole("alert")).toBeTruthy();
    typeEmail("reader2@example.test");
    expect(screen.queryByRole("alert")).toBeNull();
  }, 10_000);

  it("refuses an address that is not one without calling the function", () => {
    render(<Footer />);
    typeEmail("not-an-address");
    subscribe();
    expect(screen.getByRole("alert").textContent).toBe(
      "Please enter a valid email.",
    );
    expect(invoke).not.toHaveBeenCalled();
  });

  it("dates the copyright line with the current year", () => {
    render(<Footer />);
    expect(
      screen.getByText(
        new RegExp(`© ${new Date().getFullYear()} YOURHEALTH CHECKUP LTD`),
      ),
    ).toBeTruthy();
  });
});
