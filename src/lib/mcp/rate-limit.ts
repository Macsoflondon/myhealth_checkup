// Shared fixed-window rate limit for the public MCP function.
// The counter lives in the database (public.rate_limit_hit), so the limit
// holds across every edge isolate. The client is identified only by a keyed
// hash (HMAC-SHA-256) of its trusted IP; the raw IP is never stored or logged.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const PUBLIC_RATE_LIMIT = 60;
export const PUBLIC_RATE_WINDOW_SECONDS = 60;
export const PUBLIC_RATE_ENDPOINT = "mcp-public";
export const UNKNOWN_CLIENT_KEY = "unknown";

/** Resolves true while the caller is within the limit. Throws on failure. */
export type RateCheck = (clientKey: string) => Promise<boolean>;

/** Only infrastructure-overwritten headers may identify the client. */
export function clientIp(headers: Headers): string | null {
  for (const name of ["cf-connecting-ip", "x-real-ip"]) {
    const value = headers.get(name)?.trim();
    if (!value) continue;
    if (isIpLiteral(value)) return value;
  }
  return null;
}

function isIpLiteral(value: string): boolean {
  if (/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(value)) {
    return value.split(".").every((part) => Number(part) <= 255);
  }
  if (!value.includes(":") || !/^[\da-f:.]+$/i.test(value)) return false;
  try {
    // WHATWG URL validates compressed IPv6 and embedded IPv4 without Node APIs.
    return new URL(`http://[${value}]/`).hostname.startsWith("[");
  } catch {
    return false;
  }
}

/** HMAC-SHA-256 of value under secret, as lowercase hex. */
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

/** Keyed hash of the trusted client IP, or "unknown" when there is none. */
export async function clientKeyFor(
  headers: Headers,
  secret: string | undefined,
): Promise<string> {
  const ip = clientIp(headers);
  if (!ip) return UNKNOWN_CLIENT_KEY;
  if (!secret) throw new Error("rate limit secret is not set");
  return hmacHex(secret, ip);
}

/** Seconds until the current epoch-aligned window ends (always 1 or more). */
export function secondsLeftInWindow(
  now: number = Date.now(),
  windowSeconds: number = PUBLIC_RATE_WINDOW_SECONDS,
): number {
  const elapsed = Math.floor(now / 1000) % windowSeconds;
  return windowSeconds - elapsed;
}

/** Calls public.rate_limit_hit through a lazily created service-role client. */
export function createSharedRateCheck(): RateCheck {
  let client: SupabaseClient | null = null;
  return async (clientKey) => {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("rate limit backend is not configured");
    client ??= createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await client.rpc("rate_limit_hit", {
      p_endpoint: PUBLIC_RATE_ENDPOINT,
      p_client_key: clientKey,
      p_limit: PUBLIC_RATE_LIMIT,
      p_window_seconds: PUBLIC_RATE_WINDOW_SECONDS,
    });
    if (error) throw new Error("rate limit call failed");
    return data !== false;
  };
}

type Handler = (request: Request) => Response | Promise<Response>;

export type RateLimitDeps = {
  check: RateCheck;
  secret: () => string | undefined;
  now?: () => number;
};

export function withRateLimit(handler: Handler, deps: RateLimitDeps): Handler {
  return async (request) => {
    // CORS preflights are free so browsers can still discover the server.
    if (request.method === "OPTIONS") return handler(request);
    let allowed = true;
    try {
      const key = await clientKeyFor(request.headers, deps.secret());
      allowed = await deps.check(key);
    } catch {
      // Fail open so the public server stays up; never log the address.
      console.warn("mcp-public: rate limit check failed, request allowed");
    }
    if (!allowed) {
      return new Response(
        JSON.stringify({
          error: "Too many requests. Limit is 60 per minute per IP address.",
        }),
        {
          status: 429,
          headers: {
            "content-type": "application/json",
            "retry-after": String(
              secondsLeftInWindow((deps.now ?? Date.now)()),
            ),
            "access-control-allow-origin": "*",
          },
        },
      );
    }
    return handler(request);
  };
}

type DenoLike = { serve: (handler: Handler) => unknown };

// The generated function entry ends with Deno.serve(createSupabaseHandler(...))
// and offers no middleware hook, so wrap Deno.serve before that line runs.
// No-op outside Deno (Vite build, manifest extraction, unit tests).
export function installDenoServeRateLimit(
  target: unknown = globalThis,
): boolean {
  const deno = (target as { Deno?: DenoLike }).Deno;
  if (!deno || typeof deno.serve !== "function") return false;
  const original = deno.serve.bind(deno);
  const deps: RateLimitDeps = {
    check: createSharedRateCheck(),
    secret: () => process.env.SUPABASE_SERVICE_ROLE_KEY,
  };
  deno.serve = (handler: Handler) => original(withRateLimit(handler, deps));
  return true;
}
