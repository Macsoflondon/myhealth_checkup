/**
 * Shared database rate limits for public functions, counted by
 * public.rate_limit_hit (fixed windows, at most one hour).
 * A per-address key is an HMAC-SHA-256 of the trusted client IP under the
 * service-role key, so no raw address is stored or logged.
 */
import { clientIp } from "./client-ip.ts";

export const UNKNOWN_CLIENT_KEY = "unknown";
export const GLOBAL_CLIENT_KEY = "all-callers";

interface RpcResult {
  data: unknown;
  error: unknown;
}

/** The one call this module needs from a Supabase service-role client. */
export interface RateLimitClient {
  rpc(name: string, args: Record<string, unknown>): PromiseLike<RpcResult>;
}

export async function hmacHex(secret: string, value: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(value));
  return Array.from(new Uint8Array(mac), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

/** Keyed hash of the trusted client IP; callers with no trusted IP share one key. */
export async function ipRateKey(
  headers: Headers,
  secret: string | undefined,
): Promise<string> {
  const ip = clientIp(headers);
  if (!ip) return UNKNOWN_CLIENT_KEY;
  if (!secret) throw new Error("rate limit secret is not set");
  return hmacHex(secret, ip);
}

/** Counts one hit. True while the caller is within the limit. Throws when the counter fails. */
export async function rateLimitHit(
  client: RateLimitClient,
  endpoint: string,
  clientKey: string,
  limit: number,
  windowSeconds = 60,
): Promise<boolean> {
  const { data, error } = await client.rpc("rate_limit_hit", {
    p_endpoint: endpoint,
    p_client_key: clientKey,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) throw new Error("rate limit call failed");
  return data !== false;
}

/**
 * One shared hourly budget for outbound email from a public function.
 * Fails closed: when the counter cannot be read, no email is sent.
 */
export async function outboundEmailAllowed(
  client: RateLimitClient,
  functionName: string,
  hourlyLimit: number,
): Promise<boolean> {
  try {
    return await rateLimitHit(
      client,
      `${functionName}-email-global`,
      GLOBAL_CLIENT_KEY,
      hourlyLimit,
      3600,
    );
  } catch {
    console.warn(`${functionName}: email cap check failed, email skipped`);
    return false;
  }
}
