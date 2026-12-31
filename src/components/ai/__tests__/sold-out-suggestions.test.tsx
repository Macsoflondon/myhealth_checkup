import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

// Both tools leave a sold-out test out at the source. This is the second
// line: a test that sold out after it was suggested still says so.
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/router-compat", () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}));
vi.mock("@/components/cards/UniversalTestCard", () => ({
  UniversalTestCard: () => null,
}));
const kit = (total: number) => ({
  id: `t-${total}`,
  test_name: `Test ${total}`,
  price: total,
  is_addon: false,
  collection_routes: [
    {
      route: "home_kit" as const,
      label: "At-home kit",
      cost: "included" as const,
      fee: 0,
      total,
    },
  ],
});
vi.mock("@/hooks/queries/useResolvedRecommendations", () => ({
  useResolvedRecommendations: () => ({
    data: [kit(20), kit(60)],
    isLoading: false,
  }),
}));

import { RecommendationResults } from "@/components/ai/RecommendationEngine";
import { TestProviders } from "@/test/test-providers";

const finder = (soldOut: string[]) =>
  render(
    <TestProviders soldOut={soldOut}>
      <RecommendationResults
        result={{
          medicalDisclaimer: "d",
          analysis: "a",
          recommendedTests: [20, 60].map((total) => ({
            actualTestId: `t-${total}`,
            testName: `Test ${total}`,
            provider: "Medichecks",
            providerId: "medichecks",
            price: total,
            reason: "r",
            category: "c",
          })),
          generalGuidance: "g",
          whenToSeeDoctor: "w",
          hasRecommendations: true,
        }}
      />
    </TestProviders>,
  ).container.textContent;

describe("a suggested test that has sold out", () => {
  it("sets no from price for the suggestions", () => {
    expect(finder([])).toContain("from £20.00");
  });
  it("leaves the from price to the tests on sale", () => {
    expect(finder(["t-20"])).toContain("from £60.00");
  });
  it("leaves no from price when every suggestion is sold out", () => {
    expect(finder(["t-20", "t-60"])).toContain("Individual prices shown");
    expect(screen.queryByText(/from £/)).toBeNull();
  });
});
