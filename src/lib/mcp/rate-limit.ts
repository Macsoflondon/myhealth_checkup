// The site server's helpers for limits that count in the database
// (public.rate_limit_hit). The functions' own code, so the site and the
// functions read a caller's address, count it and hash it by one rule.
export {
  clientIp,
  clientRateAddress,
} from "../../../supabase/functions/_shared/client-ip";
export { hmacHex } from "../../../supabase/functions/_shared/rate-limit";

/** Seconds until the current epoch-aligned window ends (always 1 or more). */
export function secondsLeftInWindow(
  now: number = Date.now(),
  windowSeconds = 60,
): number {
  const elapsed = Math.floor(now / 1000) % windowSeconds;
  return windowSeconds - elapsed;
}
