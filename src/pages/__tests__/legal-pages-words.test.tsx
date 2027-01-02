/** The words a visitor reads, drawn: a broken join or an empty list shows here. */
import { cleanup, render } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { HelmetProvider } from "react-helmet-async";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BROWSER_STORAGE } from "@/data/browser-storage";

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
afterEach(cleanup);

describe("the legal pages as a visitor reads them", () => {
  it("the cookie page shows every item it lists, and where pictures come from", async () => {
    const text = await wordsOf(() => import("@/pages/CookiePolicyPage"));
    for (const { items } of BROWSER_STORAGE)
      for (const { name, purpose } of items) {
        expect(text).toContain(name);
        expect(text).toContain(purpose);
      }
    expect(text).toContain(
      "from consent.cookiebot.com and consentcdn.cookiebot.com. We do not load it while you are signed in.",
    );
    expect(text).toContain("www.medichecks.com");
    expect(text).not.toContain("mhc-os-range");
    expect(text).not.toContain("supabase.co");
  });

  it("the privacy page states each period in a whole sentence", async () => {
    const text = await wordsOf(
      () => import("@/components/compliance/PrivacyPolicy"),
    );
    for (const sentence of [
      "We delete that code within 3 hours.",
      "Click records are deleted automatically after 24 months.",
      "We delete the stored copy after 24 months, and we can delete it sooner if you ask.",
      "The link works for 7 days.",
      "we delete your address 30 days after the link runs out.",
      "We delete these records after 90 days.",
      "and delete them after 30 days.",
      "We delete these codes within 2 days.",
      "We delete that record within 400 days.",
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
