import { clientIp, hmacHex, secondsLeftInWindow } from "@/lib/mcp/rate-limit";
import { loadAdmin } from "@/lib/server/visitor-rate-limit";

export type SharedRateOutcome = "allowed" | "limited" | "unavailable";

export type SharedRateOptions = {
  endpoint: string;
  limit: number;
  windowSeconds?: number;
  /** Fixed counter key shared by every caller (a global cap), instead of the caller's address hash. */
  clientKey?: string;
};

type ResolvedRateOptions = Required<Omit<SharedRateOptions, "clientKey">>;

/** One hit on the shared counter. Resolves true while within the limit; throws on failure. */
export type SharedRateHit = (
  clientKey: string,
  options: ResolvedRateOptions,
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
  const resolved: ResolvedRateOptions = {
    endpoint: options.endpoint,
    limit: options.limit,
    windowSeconds: options.windowSeconds ?? 60,
  };
  try {
    const { secret, hit } = deps ?? (await defaultDeps());
    if (!secret || !hit) return "unavailable";
    let key = options.clientKey;
    if (key === undefined) {
      const ip = clientIp(request.headers);
      key = ip ? await hmacHex(secret, ip) : "unknown";
    }
    return (await hit(key, resolved)) ? "allowed" : "limited";
  } catch {
    return "unavailable";
  }
}

export type SharedRateSeriesResult =
  | { outcome: "allowed" }
  | { outcome: "limited"; rule: SharedRateOptions }
  | { outcome: "unavailable" };

/**
 * Applies several limits in order and stops at the first that does not
 * allow the request, so a caller over its own limit never spends a later,
 * wider cap. Any failure answers "unavailable" (fail closed).
 */
export async function sharedRateLimitSeries(
  request: Request,
  rules: readonly SharedRateOptions[],
  deps?: SharedRateDeps,
): Promise<SharedRateSeriesResult> {
  let resolvedDeps: SharedRateDeps;
  try {
    resolvedDeps = deps ?? (await defaultDeps());
  } catch {
    return { outcome: "unavailable" };
  }
  for (const rule of rules) {
    const outcome = await sharedRateLimit(request, rule, resolvedDeps);
    if (outcome === "unavailable") return { outcome };
    if (outcome === "limited") return { outcome, rule };
  }
  return { outcome: "allowed" };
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
