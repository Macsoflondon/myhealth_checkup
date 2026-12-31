import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TestProviders } from "@/test/test-providers";

const { auth } = vi.hoisted(() => ({
  auth: { user: null as { id: string } | null },
}));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("@/api/supabase/savedProviders.api", () => ({
  savedProvidersApi: {
    getUserSavedProviders: async () => ({ data: [], error: null }),
  },
}));
vi.mock("@/components/layout/Header", () => ({ default: () => null }));
vi.mock("@/components/layout/Footer", () => ({ default: () => null }));
vi.mock("@/lib/router-compat", () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUser: async () => ({ data: { user: null } }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => undefined } },
      }),
    },
    from: () => {
      throw new Error("not read in this test");
    },
  },
}));

import FeaturedProvidersGlass, {
  PROVIDERS,
} from "@/components/sections/FeaturedProvidersGlass";
import BloodTestAnalysisPage from "@/pages/BloodTestAnalysisPage";

describe("a public page never asks a visitor to sign in", () => {
  beforeEach(() => {
    auth.user = null;
  });
  const cards = () =>
    render(
      <TestProviders>
        <FeaturedProvidersGlass />
      </TestProviders>,
    );

  it("shows no save button to a visitor", () => {
    cards();
    expect(screen.queryByTitle("Save provider")).not.toBeInTheDocument();
  });

  it("shows a member an empty heart until the provider is saved", async () => {
    auth.user = { id: "u1" };
    cards();
    const hearts = await screen.findAllByTitle("Save provider");
    expect(hearts).toHaveLength(PROVIDERS.length);
    expect(hearts[0]).toHaveAttribute("aria-pressed", "false");
    expect(hearts[0]!.className).not.toContain("fill-");
  });

  it("the analysis page says what works without an account", () => {
    render(
      <HelmetProvider>
        <BloodTestAnalysisPage />
      </HelmetProvider>,
    );
    expect(
      screen.getByText("Member accounts are not open yet"),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/sign[ -]in/i);
    expect(
      screen.getByRole("link", { name: "Look up a biomarker" }),
    ).toHaveAttribute("href", "/biomarker-database");
  });

  it("no public page, route, hook or translation holds such a prompt", () => {
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name).replaceAll("\\", "/");
        if (entry.isDirectory()) return files(path);
        return /\.(?:tsx?|json)$/.test(path) && !/\.test\.tsx?$/.test(path)
          ? [path]
          : [];
      });
    const read = files("src");
    expect(read.length).toBeGreaterThan(500);
    const found = read
      // Admin screens, and the member pages kept for when accounts open.
      .filter(
        (path) =>
          !/\/(admin|control|auth)\/|\/Admin|\/mcp\/|^src\/pages\/Auth\.tsx$|dashboard\/ChangePasswordCard/.test(
            path,
          ),
      )
      .filter((path) =>
        // A comment is not shown to anyone.
        readFileSync(path, "utf8")
          .replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, "")
          .replace(/\s+/g, " ")
          .match(
            /\b(?:sign|log)(?:ed)?[ -]?in (?:to|required|first)\b|\bcreate an? (?:free )?account to\b|\bsign up to (?:save|see|keep)\b/i,
          ),
      );
    expect(found).toEqual([]);
  });
});
