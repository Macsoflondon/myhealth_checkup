import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { CategoryFilters } from "../CategoryFilters";

// A rating is the score a provider states on its own website, on the platform
// it names. Scores from different platforms are not comparable, so no page
// orders tests by them (provider-ratings-service.ts).
it("offers no order by rating", () => {
  render(
    <CategoryFilters sort="popular" onSortChange={() => {}} resultCount={3} />,
  );
  expect(
    screen.getAllByRole("option").map((option) => option.textContent),
  ).toEqual([
    "Most popular",
    "Price: Low → High",
    "Price: High → Low",
    "Most biomarkers",
    "Fastest results",
  ]);
});
