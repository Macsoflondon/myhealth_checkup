// The complaints page says only what happened: a reference when the message
// is stored, "emailed" only when the email was accepted.
import type { ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke } },
}));
vi.mock("@/components/layout/Header", () => ({ default: () => null }));
vi.mock("@/components/layout/Footer", () => ({ default: () => null }));
vi.mock("@/components/sections/PageBanner", () => ({ default: () => null }));
vi.mock("react-helmet-async", () => ({ Helmet: () => null }));
// The real control opens a popover, which this test has no need of.
vi.mock("@/components/ui/select", () => ({
  Select: ({
    value,
    onValueChange,
    children,
  }: {
    value: string;
    onValueChange: (value: string) => void;
    children: ReactNode;
  }) => (
    <select
      aria-label="Type of submission"
      value={value}
      onChange={(event) => onValueChange(event.target.value)}
    >
      <option value="" />
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: ReactNode }) => (
    <option value={value}>{children}</option>
  ),
}));

const { default: ComplaintsPage } = await import("../ComplaintsPage");

const MESSAGE = "The price on your page did not match the provider page.";

async function send() {
  render(<ComplaintsPage />);
  const type = (label: RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  type(/Your name/, "A Consumer");
  type(/Email address/, "consumer@example.test");
  type(/Type of submission/, "complaint");
  type(/Your message/, MESSAGE);
  fireEvent.click(screen.getByRole("checkbox"));
  // The answer arrives after the press: let the page settle on it.
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
  });
}

beforeEach(() => invoke.mockReset());
afterEach(cleanup);

describe("ComplaintsPage", () => {
  it("says how long a complaint is kept, where the consent is given", () => {
    render(<ComplaintsPage />);
    expect(
      screen.getByText(
        "We keep your message and contact details for 24 months from the day we receive them, then delete them.",
      ),
    ).toBeTruthy();
  });

  it("shows the reference and says it was emailed when it was", async () => {
    invoke.mockResolvedValue({
      data: { ok: true, reference: "MHC-ABC-1234", acknowledged: true },
      error: null,
    });
    await send();
    const done = await screen.findByRole("status");
    expect(done.textContent).toContain("We have your message");
    expect(done.textContent).toContain(
      "Your reference is MHC-ABC-1234. We have emailed it to you.",
    );
    expect(invoke).toHaveBeenCalledWith("submit-complaint", {
      body: expect.objectContaining({ message: MESSAGE, consent: true }),
    });
  });

  it("does not claim an email that was not sent", async () => {
    invoke.mockResolvedValue({
      data: { ok: true, reference: "MHC-ABC-1234", acknowledged: false },
      error: null,
    });
    await send();
    const done = await screen.findByRole("status");
    expect(done.textContent).toContain(
      "Your reference is MHC-ABC-1234. We could not email it to you, so please note it down.",
    );
    expect(done.textContent).not.toContain("We have emailed it to you");
  });

  it("does not say received when the answer holds no reference", async () => {
    invoke.mockResolvedValue({ data: { ok: true }, error: null });
    await send();
    expect(
      (await screen.findByText(/we have not received it/)).textContent,
    ).toBe(
      "We could not send your message, so we have not received it. Please email support@myhealthcheckup.co.uk.",
    );
    expect(screen.queryByRole("status")).toBeNull();
    // What was typed is still there to send again.
    expect(
      (screen.getByLabelText(/Your message/) as HTMLTextAreaElement).value,
    ).toBe(MESSAGE);
  });

  it("shows the function's own sentence when it refuses", async () => {
    invoke.mockResolvedValue({
      data: {
        error:
          "You have sent several messages in the last hour. Please try again later or email support@myhealthcheckup.co.uk.",
      },
      error: null,
    });
    await send();
    expect(
      await screen.findByText(
        /You have sent several messages in the last hour/,
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("states one set of response times, the set the emails state", () => {
    render(<ComplaintsPage />);
    const page = document.body.textContent ?? "";
    // Each time appears once. A second block used to say 1, 5 and 20 days.
    const times = [
      ...page.matchAll(/\d+ (?:business|working|calendar) days?/g),
    ].map((found) => found[0]);
    expect(times.sort()).toEqual([
      "10 business days",
      "2 business days",
      "30 calendar days",
    ]);
    // The acknowledgement and the email to support promise the same.
    const emails = readFileSync(
      "supabase/functions/submit-complaint/index.ts",
      "utf8",
    );
    const promised = [
      ...new Set(
        [...emails.matchAll(/\d+ (?:business|working|calendar) days?/g)].map(
          (found) => found[0],
        ),
      ),
    ];
    expect(promised.sort()).toEqual(times);
  });
});
