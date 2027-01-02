import { cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

vi.mock("@/lib/router-compat", () => ({
  Link: ({ children, to }: { children?: ReactNode; to?: string }) => (
    <a href={to}>{children}</a>
  ),
  useNavigate: () => () => {},
}));
vi.mock("@/hooks/useSavedProviders", () => ({
  useSavedProviders: () => ({
    canSave: false,
    isProviderSaved: () => false,
    toggleSaveProvider: () => undefined,
  }),
}));
const rating = vi.hoisted(() => ({ checked_at: "" }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: queryStub((table) => ({
      data:
        table === "provider_ratings"
          ? [
              {
                provider_id: "medichecks",
                is_provider_stated: true,
                source: "trustpilot",
                source_url: "https://provider.example/",
                // A score shows only with the provider's own listing.
                listing_url: "https://uk.trustpilot.com/review/medichecks.com",
                rating: 4.4,
                review_count: 4000,
                checked_at: rating.checked_at,
              },
            ]
          : [],
      error: null,
    })).from,
  },
}));

import FeaturedProvidersGlass from "../FeaturedProvidersGlass";
import { MAX_SCORE_AGE_DAYS } from "../../../../supabase/functions/_shared/review-scores";
import { TestProviders } from "@/test/test-providers";

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString();
const show = (checked_at: string) => {
  rating.checked_at = checked_at;
  return render(
    <TestProviders>
      <FeaturedProvidersGlass />
    </TestProviders>,
  ).container;
};

afterEach(cleanup);

it("shows no small coloured dot without a word beside it", () => {
  const page = show(daysAgo(0));
  const dots = [...page.querySelectorAll<HTMLElement>("span.rounded-full")];
  expect(dots.filter((dot) => !dot.parentElement?.textContent?.trim())).toEqual(
    [],
  );
});

it("shows a rating checked lately, and nothing of one checked long ago", async () => {
  const fresh = show(daysAgo(1));
  await vi.waitFor(() => expect(fresh.textContent).toContain("4.4"));
  cleanup();
  const old = show(daysAgo(MAX_SCORE_AGE_DAYS + 1));
  await new Promise((done) => setTimeout(done, 50));
  expect(old.textContent).not.toMatch(/4\.4|Trustpilot|\b0\.0\b|reviews/);
});
