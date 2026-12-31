/**
 * UTM parameter builder for tracking outgoing clicks to provider sites
 * All external links should use these utilities for analytics
 */

interface UTMParams {
  source?: string;
  medium?: string;
  campaign?: string;
  content?: string;
  providerId?: string;
}

const DEFAULT_UTM: UTMParams = {
  source: "myhealthcheckup",
  medium: "comparison",
  campaign: "test-comparison",
};

/**
 * Build a URL with UTM tracking parameters
 */
export function toHttpsUrl(hostOrUrl: string): string {
  const stripped = hostOrUrl.trim().replace(/^https?:\/\//i, "");
  return `https://${stripped}`;
}

function buildTrackedUrl(baseUrl: string, params?: UTMParams): string {
  const mergedParams = { ...DEFAULT_UTM, ...params };

  try {
    const url = new URL(baseUrl);

    if (mergedParams.source) {
      url.searchParams.set("utm_source", mergedParams.source);
    }
    if (mergedParams.medium) {
      url.searchParams.set("utm_medium", mergedParams.medium);
    }
    if (mergedParams.campaign) {
      url.searchParams.set("utm_campaign", mergedParams.campaign);
    }
    if (mergedParams.content) {
      url.searchParams.set("utm_content", mergedParams.content);
    }
    if (mergedParams.providerId) {
      url.searchParams.set("provider_id", mergedParams.providerId);
    }

    return url.toString();
  } catch {
    // If URL is invalid, return original with query string appended
    const separator = baseUrl.includes("?") ? "&" : "?";
    const queryParts: string[] = [];

    if (mergedParams.source)
      queryParts.push(`utm_source=${encodeURIComponent(mergedParams.source)}`);
    if (mergedParams.medium)
      queryParts.push(`utm_medium=${encodeURIComponent(mergedParams.medium)}`);
    if (mergedParams.campaign)
      queryParts.push(
        `utm_campaign=${encodeURIComponent(mergedParams.campaign)}`,
      );
    if (mergedParams.content)
      queryParts.push(
        `utm_content=${encodeURIComponent(mergedParams.content)}`,
      );
    if (mergedParams.providerId)
      queryParts.push(
        `provider_id=${encodeURIComponent(mergedParams.providerId)}`,
      );

    return `${baseUrl}${separator}${queryParts.join("&")}`;
  }
}

/** The longest test name sent to a provider, in characters. */
const CONTENT_LENGTH = 50;

/**
 * Build provider booking URL with tracking. The name goes in as it is:
 * buildTrackedUrl encodes every value, so the provider decodes it once.
 */
export function buildProviderBookingUrl(
  providerUrl: string,
  providerId: string,
  testName?: string,
): string {
  return buildTrackedUrl(providerUrl, {
    source: "myhealthcheckup",
    medium: "booking",
    campaign: "test-booking",
    // Cut by character: substring can leave half of one.
    content: testName
      ? Array.from(testName).slice(0, CONTENT_LENGTH).join("")
      : undefined,
    providerId,
  });
}

/**
 * Build provider website URL with tracking
 */
export function buildProviderWebsiteUrl(
  providerUrl: string,
  providerId: string,
): string {
  return buildTrackedUrl(providerUrl, {
    source: "myhealthcheckup",
    medium: "referral",
    campaign: "provider-profile",
    providerId,
  });
}

/**
 * Attributes of a link to a provider. "sponsored" tells search engines that we
 * may earn a commission from it, as the note beside each booking link tells
 * the reader.
 */
export const externalLinkProps = {
  target: "_blank" as const,
  rel: "noopener noreferrer sponsored" as const,
};
