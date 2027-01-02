import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProviderStatedRating } from "@/services/provider-ratings-service";
import { ProviderRatingBadge } from "./ProviderRatingBadge";

const state = vi.hoisted(() => ({ rating: null as unknown }));
vi.mock("@/hooks/queries/useProviderRatings", () => ({
  useProviderRatings: () => ({ getRating: () => state.rating }),
}));

const RATING: ProviderStatedRating = {
  providerId: "medichecks",
  platform: "Feefo",
  sourceUrl: "https://www.medichecks.com/",
  listingUrl: "https://www.feefo.com/en-GB/reviews/medichecks",
  rating: 4.7,
  reviewCount: null,
  checkedAt: "2027-01-02T02:50:04Z",
};

describe("ProviderRatingBadge", () => {
  beforeEach(() => {
    state.rating = RATING;
  });

  it("says where the score comes from, links to the page and the listing, and gives the date", () => {
    const { container, getAllByRole } = render(
      <ProviderRatingBadge provider="medichecks" />,
    );
    expect(container.textContent).toBe(
      "4.7 out of 5 on Feefo, as stated on the provider’s website. Checked 02/01/2027. See the listing on Feefo",
    );
    expect(
      getAllByRole("link").map((link) => [
        link.textContent,
        link.getAttribute("href"),
      ]),
    ).toEqual([
      ["the provider’s website", RATING.sourceUrl],
      ["See the listing on Feefo", RATING.listingUrl],
    ]);
  });

  it("gives a number of reviews only when one is stored", () => {
    state.rating = { ...RATING, platform: "Google", reviewCount: 1383 };
    const { container } = render(<ProviderRatingBadge provider="clinilabs" />);
    expect(container.textContent).toContain(
      "4.7 out of 5 on Google from 1,383 reviews, as stated on",
    );
  });

  it("shows nothing for a provider with no stated score", () => {
    state.rating = null;
    const { container } = render(<ProviderRatingBadge provider="randox" />);
    expect(container.innerHTML).toBe("");
  });
});
