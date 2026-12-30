import {
  clientRateAddress,
  hmacHex,
  secondsLeftInWindow,
} from "@/lib/mcp/rate-limit";
import { loadAdmin } from "@/lib/server/visitor-rate-limit";

/** limited_today: over the rule's perDay, so waiting for the next window does not help. */
export type SharedRateOutcome =
  "allowed" | "limited" | "limited_today" | "unavailable";

export type SharedRateOptions = {
  endpoint: string;
  limit: number;
  windowSeconds?: number;
  /** Fixed counter key shared by every caller (a global cap), instead of the caller's address hash. */
  clientKey?: string;
  /**
   * At most this many hits in the last 24 hours as well. The endpoint must end
   * in "-daily": the clean-up job keeps only those rows for longer than an hour.
   */
  perDay?: number;
};

type ResolvedRateOptions = Required<
  Omit<SharedRateOptions, "clientKey" | "perDay">
>;

/** One hit on the shared counter. Resolves true while within the limit; throws on failure. */
type SharedRateHit = (
  clientKey: string,
  options: ResolvedRateOptions,
) => Promise<boolean>;

export type SharedRateDeps = {
  secret: string | undefined;
  hit: SharedRateHit | null;
  /** Hits of one caller in the last 24 hours. Throws when they cannot be read. */
  today?: (clientKey: string, endpoint: string) => Promise<number>;
};

/**
 * Counts one request against public.rate_limit_hit, which every server
 * isolate shares. The caller is identified only by an HMAC-SHA-256 of the
 * trusted IP under the service-role key ("unknown" when there is none), and
 * for IPv6 of its /64, which is what one connection holds; the raw IP is
 * never stored or logged. Any failure answers "unavailable" so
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
    const { secret, hit, today } = deps ?? (await defaultDeps());
    if (!secret || !hit) return "unavailable";
    let key = options.clientKey;
    if (key === undefined) {
      // The IPv4 address, or the /64 of an IPv6 one.
      const address = clientRateAddress(request.headers);
      key = address ? await hmacHex(secret, address) : "unknown";
    }
    if (!(await hit(key, resolved))) return "limited";
    if (options.perDay === undefined) return "allowed";
    if (!today) return "unavailable";
    return (await today(key, options.endpoint)) <= options.perDay
      ? "allowed"
      : "limited_today";
  } catch {
    return "unavailable";
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

export type SharedRateSeriesResult =
  | { outcome: "allowed" }
  | { outcome: "limited" | "limited_today"; rule: SharedRateOptions }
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
    if (outcome !== "allowed") return { outcome, rule };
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
    today: async (clientKey, endpoint) => {
      const { data, error } = await admin
        .from("api_rate_limits")
        .select("request_count")
        .eq("endpoint", endpoint)
        .eq("client_key", clientKey)
        .gte("window_start", new Date(Date.now() - DAY_MS).toISOString());
      if (error) throw new Error("rate limit read failed");
      return data.reduce((sum, row) => sum + (row.request_count ?? 0), 0);
    },
  };
}

export { secondsLeftInWindow };
