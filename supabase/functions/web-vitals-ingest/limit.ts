// Per-address limit for anonymous web-vitals beacons.
import {
  ipRateKey,
  rateLimitHit,
  type RateLimitClient,
} from "../_shared/rate-limit.ts";

export const WEB_VITALS_ENDPOINT = "web-vitals";
export const WEB_VITALS_LIMIT = 30;
export const WEB_VITALS_WINDOW_SECONDS = 60;

/**
 * True while this address is within 30 beacons a minute. Fails open with a
 * warning: a counter outage must not drop real measurements.
 */
export async function beaconAllowed(
  client: RateLimitClient,
  headers: Headers,
  secret: string | undefined,
): Promise<boolean> {
  try {
    const key = await ipRateKey(headers, secret);
    return await rateLimitHit(
      client,
      WEB_VITALS_ENDPOINT,
      key,
      WEB_VITALS_LIMIT,
      WEB_VITALS_WINDOW_SECONDS,
    );
  } catch {
    console.warn("web-vitals-ingest: rate limit check failed, beacon allowed");
    return true;
  }
}

/** Over the limit: 204 with no body, so a beacon is never retried. */
export function overLimitResponse(headers: Record<string, string>): Response {
  return new Response(null, { status: 204, headers });
}
