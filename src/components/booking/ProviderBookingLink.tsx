import { forwardRef, type AnchorHTMLAttributes } from "react";
import { providerLinkRel } from "@/lib/affiliate/commission-disclosure";
import { buildProviderBookingUrl } from "@/utils/urlTracking";

interface ProviderBookingLinkProps extends Omit<
  AnchorHTMLAttributes<HTMLAnchorElement>,
  "href" | "target" | "rel"
> {
  /** The test's own address, as its listed row gives it. */
  url: string;
  providerId: string;
  /** The listed test this link books, so the click is counted for it. */
  testId: string | null | undefined;
  /** Where on the page the link sits, for the click record. */
  placement: "detail" | "comparison";
  testName?: string;
}

/**
 * The one booking link of the test page and its price table: the test's
 * address with our campaign fields. It is marked as a paid link only when the
 * provider's links carry a referral code or a sub-ID, the settings the
 * commission wording reads (commission-disclosure.ts). Use it inside
 * `<Button asChild>`. The page decides whether a test has a link at all.
 *
 * The click is counted for its test. The link opens the address it holds
 * (data-affiliate-direct): the redirect cards use would drop the campaign
 * fields. Until 31/12/2026 it named no test, so 8 of the 9 bookings from a
 * test page in 60 days were counted for no test.
 */
export const ProviderBookingLink = forwardRef<
  HTMLAnchorElement,
  ProviderBookingLinkProps
>(
  (
    { url, providerId, testId, placement, testName, children, ...rest },
    ref,
  ) => (
    <a
      {...rest}
      ref={ref}
      href={buildProviderBookingUrl(url, providerId, testName)}
      target="_blank"
      rel={providerLinkRel(providerId)}
      data-affiliate-placement={placement}
      data-affiliate-direct=""
      data-affiliate-test-id={testId || undefined}
    >
      {children}
    </a>
  ),
);
ProviderBookingLink.displayName = "ProviderBookingLink";
