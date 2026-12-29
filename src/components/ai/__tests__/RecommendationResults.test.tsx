import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { TestProviders } from "@/test/test-providers";
import {
  RecommendationResults,
  type AIAnalysisResult,
} from "../RecommendationEngine";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: vi.fn() },
    auth: {
      getUser: () => Promise.resolve({ data: { user: null } }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => {} } },
      }),
    },
  },
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

// No live database under test: resolve every recommendation to null so the
// component renders its offline fallback card for each test.
vi.mock("@/hooks/queries/useResolvedRecommendations", () => ({
  useResolvedRecommendations: (recs: { testName: string }[]) => ({
    data: recs.map(() => null),
    isLoading: false,
  }),
}));

const mockResult: AIAnalysisResult = {
  medicalDisclaimer: "This is for educational purposes only.",
  analysis: "Based on your profile, we recommend the following tests.",
  recommendedTests: [
    {
      testName: "Thyroid Function Test",
      provider: "Medichecks",
      providerId: "medichecks",
      price: 39,
      reason: "Covers T3, T4 and TSH",
      category: "Thyroid",
    },
    {
      testName: "Vitamin D Test",
      provider: "Goodbody Clinic",
      providerId: "goodbody",
      price: 29,
      reason: "Measures vitamin D",
      category: "Vitamins",
    },
  ],
  generalGuidance: "Consider regular testing annually.",
  whenToSeeDoctor: "If experiencing persistent fatigue or weight changes.",
  hasRecommendations: true,
};

const wrapper = TestProviders;

describe("RecommendationResults", () => {
  it("shows suggestion count without a combined total", () => {
    render(<RecommendationResults result={mockResult} />, { wrapper });
    expect(screen.getByText("Suggested tests")).toBeInTheDocument();
    // No live price resolved, so the summary quotes none.
    expect(
      screen.getByText("Individual prices shown per test"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/£29/)).not.toBeInTheDocument();
    expect(screen.queryByText("£68")).not.toBeInTheDocument();
  });

  it("renders wellness analysis section", () => {
    render(<RecommendationResults result={mockResult} />, { wrapper });
    expect(screen.getByText("Wellness Analysis")).toBeInTheDocument();
    expect(screen.getByText(mockResult.analysis)).toBeInTheDocument();
  });

  it("renders each recommended test", () => {
    render(<RecommendationResults result={mockResult} />, { wrapper });
    expect(screen.getByText("Thyroid Function Test")).toBeInTheDocument();
    expect(screen.getByText("Vitamin D Test")).toBeInTheDocument();
    expect(screen.getByText("Covers T3, T4 and TSH")).toBeInTheDocument();
    expect(screen.getByText("Measures vitamin D")).toBeInTheDocument();
  });

  it("shows no made-up score or priority, even when an answer carries one", () => {
    const scored = {
      ...mockResult,
      recommendedTests: mockResult.recommendedTests.map((test) => ({
        ...test,
        confidence: 95,
        urgency: "high",
      })),
    };
    render(<RecommendationResults result={scored} />, { wrapper });
    expect(screen.queryByText(/% match|priority|^high$/)).toBeNull();
  });

  it("says whether AI or the site's own rules chose the tests", () => {
    const { rerender } = render(
      <RecommendationResults result={{ ...mockResult, source: "ai" }} />,
      { wrapper },
    );
    expect(screen.getByText(/^AI \(Claude, made by Anthropic\)/)).toBeVisible();
    rerender(
      <RecommendationResults result={{ ...mockResult, source: "rules" }} />,
    );
    expect(screen.getByText(/without AI/)).toBeVisible();
    expect(screen.queryByText(/^AI \(Claude/)).toBeNull();
  });

  it("puts urgent advice before everything else", () => {
    const { container } = render(
      <RecommendationResults
        result={{
          ...mockResult,
          recommendedTests: [],
          urgentAdvice: "Call 999 if it is happening now.",
        }}
      />,
      { wrapper },
    );
    const text = container.textContent ?? "";
    expect(text.indexOf("Call 999")).toBeGreaterThan(-1);
    expect(text.indexOf("Call 999")).toBeLessThan(
      text.indexOf("Wellness Analysis"),
    );
  });

  it("renders general guidance and doctor warning", () => {
    render(<RecommendationResults result={mockResult} />, { wrapper });
    expect(screen.getByText(/Consider regular testing/)).toBeInTheDocument();
    expect(screen.getByText(/persistent fatigue/)).toBeInTheDocument();
  });

  it("renders medical disclaimer", () => {
    render(<RecommendationResults result={mockResult} />, { wrapper });
    expect(screen.getByText(mockResult.medicalDisclaimer)).toBeInTheDocument();
  });

  it("handles null price gracefully", () => {
    const withNullPrice: AIAnalysisResult = {
      ...mockResult,
      recommendedTests: [{ ...mockResult.recommendedTests[0], price: null }],
    };
    render(<RecommendationResults result={withNullPrice} />, { wrapper });
    expect(screen.getByText("Thyroid Function Test")).toBeInTheDocument();
    // Missing prices fall back to a neutral message, never NaN.
    expect(screen.getByText("Suggested tests")).toBeInTheDocument();
    expect(
      screen.getByText("Individual prices shown per test"),
    ).toBeInTheDocument();
  });
});
