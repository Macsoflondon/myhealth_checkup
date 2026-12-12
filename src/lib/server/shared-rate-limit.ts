import { clientIp, hmacHex, secondsLeftInWindow } from "@/lib/mcp/rate-limit";
import { loadAdmin } from "@/lib/server/visitor-rate-limit";

export type SharedRateOutcome = "allowed" | "limited" | "unavailable";

export type SharedRateOptions = {
  endpoint: string;
  limit: number;
  windowSeconds?: number;
};

/** One hit on the shared counter. Resolves true while within the limit; throws on failure. */
export type SharedRateHit = (
  clientKey: string,
  options: Required<SharedRateOptions>,
) => Promise<boolean>;

export type SharedRateDeps = {
  secret: string | undefined;
  hit: SharedRateHit | null;
};

/**
 * Counts one request against public.rate_limit_hit, which every server
 * isolate shares. The caller is identified only by an HMAC-SHA-256 of the
 * trusted IP under the service-role key ("unknown" when there is none); the
 * raw IP is never stored or logged. Any failure answers "unavailable" so
 * paid endpoints can fail closed.
 */
export async function sharedRateLimit(
  request: Request,
  options: SharedRateOptions,
  deps?: SharedRateDeps,
): Promise<SharedRateOutcome> {
  const resolved = { windowSeconds: 60, ...options };
  try {
    const { secret, hit } = deps ?? (await defaultDeps());
    if (!secret || !hit) return "unavailable";
    const ip = clientIp(request.headers);
    const key = ip ? await hmacHex(secret, ip) : "unknown";
    return (await hit(key, resolved)) ? "allowed" : "limited";
  } catch {
    return "unavailable";
  }
}

async function defaultDeps(): Promise<SharedRateDeps> {
  const secret = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  const admin = await loadAdmin();
  if (!admin) return { secret, hit: null };
  return {
    secret,
    hit: async (clientKey, { endpoint, limit, windowSeconds }) => {
      const { data, error } = await admin.rpc("rate_limit_hit", {
        p_endpoint: endpoint,
        p_client_key: clientKey,
        p_limit: limit,
        p_window_seconds: windowSeconds,
      });
      if (error || typeof data !== "boolean")
        throw new Error("rate limit call failed");
      return data;
    },
  };
}

export { secondsLeftInWindow };
