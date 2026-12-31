import { FunctionsHttpError } from "@supabase/supabase-js";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke } },
}));

import { NewsletterLinkAction, tokenFromHash } from "./NewsletterLinkAction";

const CONFIRM = "ab".repeat(32);
const UNSUBSCRIBE = "7b0a4f6e-3c1d-4e2a-9f5b-0a1b2c3d4e5f";
const refusal = (status: number, error: string) => ({
  data: null,
  error: new FunctionsHttpError(Response.json({ error }, { status })),
});
const open = (action: "confirm" | "unsubscribe", hash: string) => {
  window.location.hash = hash;
  render(<NewsletterLinkAction action={action} />);
};
const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });

beforeEach(() => invoke.mockReset());
afterEach(() => {
  cleanup();
  window.location.hash = "";
});

describe("the links in a newsletter email", () => {
  it("reads the token after the hash and nothing else", () => {
    expect(tokenFromHash(`#token=${CONFIRM}`)).toBe(CONFIRM);
    expect(tokenFromHash(`token=${CONFIRM}&utm_source=x`)).toBe(CONFIRM);
    expect(tokenFromHash("#section")).toBe("");
    expect(tokenFromHash("")).toBe("");
  });

  it("confirms only when the button is pressed, then says so", async () => {
    invoke.mockResolvedValue({ data: { ok: true }, error: null });
    open("confirm", `#token=${CONFIRM}`);
    // Opening the page does nothing: a mail scanner that follows the link
    // must not subscribe anyone.
    expect(invoke).not.toHaveBeenCalled();
    await press("Confirm subscription");
    expect(invoke).toHaveBeenCalledWith("newsletter-subscribe", {
      body: { action: "confirm", token: CONFIRM },
    });
    expect(screen.getByRole("status").textContent).toBe(
      "You are subscribed. You can unsubscribe at any time with the link in our emails.",
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says a used or expired link is spent, and offers no second press", async () => {
    invoke.mockResolvedValue(
      refusal(
        410,
        "This link has expired or has already been used. Only the newest link works.",
      ),
    );
    open("confirm", `#token=${CONFIRM}`);
    await press("Confirm subscription");
    expect(screen.getByRole("alert").textContent).toBe(
      "This link has expired or has already been used. If you have confirmed already, you need do nothing. If not, sign up again at the foot of this page. Only the newest link works.",
    );
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it.each(["", "#token=short", `#token=${UNSUBSCRIBE}`, "#section"])(
    'never calls the function for the incomplete link "%s"',
    (hash) => {
      open("confirm", hash);
      expect(screen.getByRole("alert").textContent).toBe(
        "This link is not complete. Open the link in our email again, or sign up again at the foot of this page.",
      );
      expect(screen.queryByRole("button")).toBeNull();
      expect(invoke).not.toHaveBeenCalled();
    },
  );

  it("keeps the button after a failure that may pass, with the reason", async () => {
    invoke
      .mockResolvedValueOnce(
        refusal(429, "Too many requests. Please try again later."),
      )
      .mockResolvedValueOnce({ data: null, error: new Error("network") })
      .mockResolvedValueOnce({ data: {}, error: null })
      .mockResolvedValueOnce({ data: { ok: true }, error: null });
    open("confirm", `#token=${CONFIRM}`);
    await press("Confirm subscription");
    expect(screen.getByRole("alert").textContent).toBe(
      "Too many requests. Please try again later.",
    );
    await press("Confirm subscription");
    expect(screen.getByRole("alert").textContent).toBe(
      "We could not confirm your subscription. Please try again.",
    );
    // An answer without ok is not a subscription.
    await press("Confirm subscription");
    expect(screen.queryByRole("status")).toBeNull();
    await press("Confirm subscription");
    expect(screen.getByRole("status").textContent).toContain(
      "You are subscribed.",
    );
  });

  it("unsubscribes by the token alone, and says where to turn when it is unknown", async () => {
    invoke.mockResolvedValue({ data: { ok: true }, error: null });
    open("unsubscribe", `#token=${UNSUBSCRIBE}`);
    expect(invoke).not.toHaveBeenCalled();
    await press("Unsubscribe");
    expect(invoke).toHaveBeenCalledWith("newsletter-subscribe", {
      body: { action: "unsubscribe", token: UNSUBSCRIBE },
    });
    expect(screen.getByRole("status").textContent).toBe(
      "You are unsubscribed. We will not send you these emails unless you sign up again.",
    );
    cleanup();

    invoke.mockResolvedValue(
      refusal(404, "We could not find this subscription."),
    );
    open("unsubscribe", `#token=${UNSUBSCRIBE}`);
    await press("Unsubscribe");
    expect(screen.getByRole("alert").textContent).toBe(
      "We could not find this subscription. Please email support@myhealthcheckup.co.uk and we will remove you.",
    );
  });
});
