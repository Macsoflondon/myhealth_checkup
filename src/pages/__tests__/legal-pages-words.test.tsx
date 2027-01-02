/** The words a visitor reads, drawn: a broken join or an empty list shows here. */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { HelmetProvider } from "react-helmet-async";
import { afterEach, describe, expect, it, vi } from "vitest";
import { STORED_ITEMS } from "@/lib/legal/browser-storage";

const session = vi.hoisted(() => ({ stored: false }));
vi.mock("@/lib/stored-session", async (original) => ({
  ...(await original<typeof import("@/lib/stored-session")>()),
  hasStoredSession: () => session.stored,
}));

vi.mock("@/components/layout/Header", () => ({ default: () => null }));
vi.mock("@/components/layout/Footer", () => ({ default: () => null }));
vi.mock("@/components/sections/QuizCTABanner", () => ({
  default: () => null,
}));
vi.mock("@/lib/router-compat", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));

const wordsOf = async (
  load: () => Promise<{ default: ComponentType }>,
): Promise<string> => {
  const Page = (await load()).default;
  const { container } = render(
    <HelmetProvider>
      <Page />
    </HelmetProvider>,
  );
  return (container.textContent ?? "").replace(/\s+/g, " ");
};
afterEach(() => {
  cleanup();
  session.stored = false;
});

describe("the legal pages as a visitor reads them", () => {
  it("the cookie page shows every item it lists, with who sets it and why", async () => {
    const text = await wordsOf(() => import("@/pages/CookiePolicyPage"));
    expect(STORED_ITEMS.length).toBeGreaterThan(15);
    for (const { name, purpose, setBy, lasts } of STORED_ITEMS)
      for (const shown of [name, purpose, setBy, lasts])
        expect(text).toContain(shown);
    // The sign-in counter went with the old sign-in code on 01/01/2027.
    expect(text).not.toContain("login_attempts");
  });

  // The banner never loads while a session is in the browser's storage, so
  // the button cannot open it. The page says why.
  it("the cookie page tells a signed-in person why the settings stay shut", async () => {
    session.stored = true;
    const { default: Page } = await import("@/pages/CookiePolicyPage");
    render(<Page />);
    fireEvent.click(
      screen.getByRole("button", { name: "Change my cookie choice" }),
    );
    expect(screen.getByRole("alert").textContent).toBe(
      "We do not load the cookie banner while you are signed in. Sign out to change your choice.",
    );
  });

  it("the cookie page says so when the settings do not open", async () => {
    const { default: Page } = await import("@/pages/CookiePolicyPage");
    render(<Page />);
    fireEvent.click(
      screen.getByRole("button", { name: "Change my cookie choice" }),
    );
    expect((await screen.findByRole("alert")).textContent).toContain(
      "The cookie settings did not open.",
    );
  });

  it("the privacy page states each period in a whole sentence", async () => {
    const text = await wordsOf(
      () => import("@/components/compliance/PrivacyPolicy"),
    );
    for (const sentence of [
      "24 months. The scrambled code: within 3 hours.",
      "We delete the stored copy after 24 months, and sooner if you ask.",
      "The link to confirm works for 7 days.",
      "we delete your address 30 days after the link runs out.",
      "Page speed: 90 days.",
      "Blocked script reports: 30 days.",
      "The scrambled codes: within 2 days.",
      "We delete that record within 400 days.",
      "Clean-up runs once a day, so a record can stay up to a day longer.",
    ])
      expect(text).toContain(sentence);
  });

  it("the about page no longer says what we are building towards", async () => {
    // The owner removed the section on 02/01/2027. It counted the providers
    // we list and spoke of a launch date, grant funding and the NHS.
    const about = await wordsOf(() => import("@/pages/AboutUsPage"));
    expect(about).not.toMatch(
      /building towards|UK providers, including|launched in 2025|grant funding|NHS integration/i,
    );
    expect(about).toContain("We are not a marketplace.");
  });
});
