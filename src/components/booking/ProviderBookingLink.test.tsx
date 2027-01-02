import { render } from "@testing-library/react";
import { providerLinkRel } from "@/lib/affiliate/commission-disclosure";
import { describe, expect, it, vi } from "vitest";
import { ProviderBookingLink } from "./ProviderBookingLink";
import {
  handleAffiliateAnchorClick,
  type AffiliateClickPayload,
} from "@/lib/affiliate/affiliate-tracking";

const TEST_ID = "3f0a8c1e-6b1d-4c57-9a52-0d7e5b2f4a11";

const link = (testId: string | null) => {
  const { container } = render(
    <ProviderBookingLink
      url="https://www.medichecks.com/products/ferritin"
      providerId="medichecks"
      testId={testId}
      placement="detail"
      testName="Ferritin Blood Test"
    >
      Book
    </ProviderBookingLink>,
  );
  return container.querySelector("a")!;
};

describe("the test page's booking link", () => {
  it("is counted for its test and opens the address it shows", () => {
    const a = link(TEST_ID);
    const shown = a.href;
    expect(new URL(shown).searchParams.get("utm_source")).toBe(
      "myhealthcheckup",
    );
    // Marked as paid only when Medichecks' links carry a code. None do today.
    expect(a.rel).toBe(providerLinkRel("medichecks"));
    expect(a.rel).toBe("noopener noreferrer");
    expect(a.target).toBe("_blank");

    const send = vi.fn<(p: AffiliateClickPayload) => void>();
    const sent = handleAffiliateAnchorClick(
      a,
      "/provider/medichecks/tests/ferritin",
      send,
    );
    expect(sent).toMatchObject({
      provider_id: "medichecks",
      test_id: TEST_ID,
      placement: "detail",
      destination_host: "www.medichecks.com",
    });
    expect(send).toHaveBeenCalledOnce();
    // Not the redirect, which drops the campaign fields.
    expect(a.href).toBe(shown);
  });

  it("is still counted when the page holds no id for the test", () => {
    const a = link(null);
    expect(a.hasAttribute("data-affiliate-test-id")).toBe(false);
    const send = vi.fn<(p: AffiliateClickPayload) => void>();
    expect(
      handleAffiliateAnchorClick(a, "/provider/medichecks/tests/x", send)
        ?.test_id,
    ).toBeNull();
    expect(send).toHaveBeenCalledOnce();
  });
});
