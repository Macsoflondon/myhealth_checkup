import { forwardRef, type AnchorHTMLAttributes } from "react";
import {
  buildProviderBookingUrl,
  externalLinkProps,
} from "@/utils/urlTracking";

interface ProviderBookingLinkProps extends Omit<
  AnchorHTMLAttributes<HTMLAnchorElement>,
  "href" | "target" | "rel"
> {
  /** The test's own address, as its listed row gives it. */
  url: string;
  providerId: string;
  /** Where on the page the link sits, for the click record. */
  placement: "detail" | "comparison";
  testName?: string;
}

/**
 * The one booking link of the test page and its price table: the test's
 * address with our campaign fields, marked as a paid link. Use it inside
 * `<Button asChild>`. The page decides whether a test has a link at all.
 */
export const ProviderBookingLink = forwardRef<
  HTMLAnchorElement,
  ProviderBookingLinkProps
>(({ url, providerId, placement, testName, children, ...rest }, ref) => (
  <a
    {...rest}
    ref={ref}
    href={buildProviderBookingUrl(url, providerId, testName)}
    {...externalLinkProps}
    data-affiliate-placement={placement}
  >
    {children}
  </a>
));
ProviderBookingLink.displayName = "ProviderBookingLink";
