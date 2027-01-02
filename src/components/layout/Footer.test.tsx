import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { FunctionsHttpError } from "@supabase/supabase-js";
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

  it("says to check the inbox, and never that the address is subscribed", async () => {
    render(<Footer />);
    typeEmail(" reader@example.test ");
    subscribe();
    const done = await screen.findByRole("status");
    expect(done.textContent).toBe(
      "Check your inbox. We have sent you a link to confirm your subscription.",
    );
    expect(document.body.textContent).not.toMatch(/Subscribed/);
    expect(invoke).toHaveBeenCalledWith("newsletter-subscribe", {
      body: { email: "reader@example.test", source: "footer", consent: true },
    });
    // The form says what happens before the address is given.
    expect(screen.getByText(/we email you a link to confirm/)).toBeTruthy();
  });

  it("shows the function's sentence when the confirmation email could not be sent", async () => {
    // A refusal arrives as an HTTP error whose body holds the sentence.
    invoke.mockResolvedValue({
      data: null,
      error: new FunctionsHttpError(
        Response.json(
          {
            error:
              "We could not send the confirmation email. Please try again later.",
          },
          { status: 502 },
        ),
      ),
    });
    render(<Footer />);
    typeEmail("reader@example.test");
    subscribe();
    expect((await screen.findByRole("alert")).textContent).toBe(
      "We could not send the confirmation email. Please try again later.",
    );
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("does not report a sign-up the function did not confirm", async () => {
    for (const answer of [
      { data: null, error: null },
      { data: {}, error: null },
      { data: null, error: new Error("network") },
    ]) {
      invoke.mockResolvedValue(answer);
      const view = render(<Footer />);
      typeEmail("reader@example.test");
      subscribe();
      expect((await screen.findByRole("alert")).textContent).toBe(
        "We could not sign you up. Please try again.",
      );
      expect(screen.queryByRole("status")).toBeNull();
      view.unmount();
    }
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
    // A year that is not this one, so a typed year cannot pass.
    vi.useFakeTimers({
      now: new Date("2031-06-15T12:00:00Z"),
      toFake: ["Date"],
    });
    try {
      render(<Footer />);
    } finally {
      vi.useRealTimers();
    }
    expect(screen.getByText(/© 2031 YOURHEALTH CHECKUP LTD/)).toBeTruthy();
  });

  it("offers no sign-in: member accounts are not open, and admins go direct", () => {
    const { container } = render(<Footer />);
    expect(container.textContent).not.toMatch(/sign in|log in/i);
    expect(
      [...container.querySelectorAll("a")]
        .map((link) => link.getAttribute("href") ?? link.getAttribute("to"))
        .filter((href) => /admin|control|auth/.test(href ?? "")),
    ).toEqual([]);
  });
});
