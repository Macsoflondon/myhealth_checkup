import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  UniversalTestCard,
  UniversalTestDetailModal,
  type UniversalTestData,
} from "@/components/cards/UniversalTestCard";
import { openAffiliateUrl } from "@/lib/affiliate/affiliate-tracking";
import { trackFunnelEvent } from "@/lib/funnelTracking";
import { isCatalogueTestId } from "@/lib/affiliate/click-redirect";
import { TestProviders } from "@/test/test-providers";

vi.mock("@/lib/funnelTracking", () => ({ trackFunnelEvent: vi.fn() }));
vi.mock("@/lib/affiliate/affiliate-tracking", async (original) => ({
  ...(await original<object>()),
  openAffiliateUrl: vi.fn(),
}));

/**
 * A test sold as a kit and as a blood draw has two cards, with the ids
 * "<id>::home_kit" and "<id>::blood_draw". The click endpoint accepts a
 * catalogue id only, so a booking from either card was refused and lost.
 */
const ID = "90261ac9-1111-4222-8333-444455556666";
const test: UniversalTestData = {
  id: `${ID}::home_kit`,
  provider_id: "goodbody-clinic",
  test_name: "Anaemia Blood Test",
  price: 49,
  collection_routes: null,
  url: "https://goodbodyclinic.com/products/anaemia-blood-test",
  url_verified: true,
};

describe("booking from a card that is one of two for its test", () => {
  beforeEach(() => vi.clearAllMocks());

  it("the endpoint takes the catalogue id and not the listing id", () => {
    expect(isCatalogueTestId(test.id)).toBe(false);
    expect(isCatalogueTestId(ID)).toBe(true);
  });

  it("the card's Book button sends the catalogue id", () => {
    render(<UniversalTestCard test={test} />, { wrapper: TestProviders });
    fireEvent.click(screen.getByRole("button", { name: /^Book / }));
    expect(openAffiliateUrl).toHaveBeenCalledWith(test.url, {
      placement: "card",
      testId: ID,
    });
    expect(trackFunnelEvent).toHaveBeenCalledWith("provider_click", {
      provider_id: "goodbody-clinic",
      test_id: ID,
    });
  });

  it("so do the dialog's booking link and its enquiry link", () => {
    const { unmount } = render(
      <UniversalTestDetailModal test={test} onClose={() => undefined} />,
      { wrapper: TestProviders },
    );
    const link = screen.getByRole("link", { name: /^Book / });
    expect(link.dataset.affiliateTestId).toBe(ID);
    fireEvent.click(link);
    expect(trackFunnelEvent).toHaveBeenCalledWith("provider_click", {
      provider_id: "goodbody-clinic",
      test_id: ID,
    });
    unmount();
    render(
      <UniversalTestDetailModal
        test={{ ...test, url: null }}
        onClose={() => undefined}
      />,
      { wrapper: TestProviders },
    );
    expect(
      screen.getByRole("link", { name: /^Enquire/ }).getAttribute("href"),
    ).toBe(`/contact?test=${ID}`);
  });
});
