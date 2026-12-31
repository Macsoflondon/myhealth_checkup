import { getProviderWebsite } from "@/constants/providers";

/**
 * Booking-link state derived from provider_tests.url / url_verified.
 * url_verified: null = never checked, true = passed, false = last check failed.
 * Only a missing or unusable URL or an explicit failed check yields "Enquire".
 */
export type BookingLinkState = "no_url" | "unchecked" | "verified" | "failed";

/**
 * Whether an address can be a test's own page: a full web address whose path
 * was not built from a missing value and is not a shop's bare product list.
 * Pure, so the server renders the same link as the browser.
 */
function isTestAddress(url: string | null | undefined): url is string {
  if (!url) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
  const segments = parsed.pathname.split("/").filter(Boolean);
  return (
    !segments.some((part) => part === "undefined" || part === "null") &&
    segments.at(-1) !== "products"
  );
}

export function getBookingLinkState(
  url: string | null | undefined,
  urlVerified: boolean | null | undefined,
): BookingLinkState {
  if (!isTestAddress(url)) return "no_url";
  if (urlVerified === true) return "verified";
  if (urlVerified === false) return "failed";
  return "unchecked";
}

export function canBookDirect(
  url: string | null | undefined,
  urlVerified: boolean | null | undefined,
): url is string {
  const state = getBookingLinkState(url, urlVerified);
  return state === "verified" || state === "unchecked";
}

/**
 * The provider's own website, for when a test's booking link cannot be
 * used, or null when we hold none. One record (`PROVIDER_WEBSITES`) serves
 * every provider: a second typed list here covered five of nine, sent the
 * other four to "#", and named a different domain for one.
 */
export function getProviderFallbackUrl(providerId: string): string | null {
  return getProviderWebsite(providerId) || null;
}
