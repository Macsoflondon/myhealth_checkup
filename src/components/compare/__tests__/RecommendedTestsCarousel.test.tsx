import "@testing-library/jest-dom/vitest";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { CompareTestData } from "@/types";
import { TestProviders } from "@/test/test-providers";
import { RecommendedTestsCarousel } from "../RecommendedTestsCarousel";

vi.mock("@/lib/router-compat", () => ({
  Link: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  useNavigate: () => () => {},
  useLocation: () => ({ pathname: "/", search: "" }),
}));

const make = (over: Partial<CompareTestData>): CompareTestData => ({
  id: "x",
  name: "Thyroid Function Blood Test",
  provider: "medichecks",
  collection_routes: null,
  price: 45,
  category: "thyroid",
  description: "",
  available: true,
  features: { turnaround: "2 working days", collection: "Finger-prick" },
  providerLogo: "",
  biomarkerCount: 3,
  ...over,
});

describe("RecommendedTestsCarousel", () => {
  it("says how the tests were chosen and claims no rating", () => {
    render(
      <RecommendedTestsCarousel
        tests={[make({ id: "a" }), make({ id: "b", name: "Advanced Thyroid" })]}
        category="thyroid"
      />,
      { wrapper: TestProviders },
    );
    expect(
      screen.getByRole("heading", { name: /thyroid tests to compare/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/best sellers first, then lower prices/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/top-rated/i)).toBeNull();
    expect(screen.queryByText(/recommended/i)).toBeNull();
  });

  it("never fills a missing description with stock copy", () => {
    render(
      <RecommendedTestsCarousel
        tests={[make({ id: "a" })]}
        category="thyroid"
      />,
      { wrapper: TestProviders },
    );
    expect(
      screen.queryByText(/comprehensive health screening for better insights/i),
    ).toBeNull();
  });
});
