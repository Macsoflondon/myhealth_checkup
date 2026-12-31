/**
 * What a provider's robots.txt asks automated readers to leave alone, and a
 * token-bucket rate limiter.
 *
 * The rules are RFC 9309's: the group that names our reader, else the group
 * for "*". The longest matching rule wins, an Allow wins a tie, "*" stands for
 * any characters and "$" ends the address. A file that cannot be read asks for
 * nothing, so an outage there never stops a sync.
 */

import { getErrorMessage } from "../errors.ts";

interface RobotsRule {
  allow: boolean;
  path: string;
}

const ROBOTS_TIMEOUT_MS = 10_000;

/** The rules that apply to a reader with this name. */
export function robotsRules(text: string, userAgent: string): RobotsRule[] {
  const product = userAgent.split("/")[0]?.trim().toLowerCase() ?? "";
  const groups: Array<{ agents: string[]; rules: RobotsRule[] }> = [];
  let naming = false;
  for (const raw of text.split(/\r?\n/)) {
    const [, key = "", value = ""] =
      /^\s*([A-Za-z-]+)\s*:\s*(.*?)\s*$/.exec(raw.replace(/#.*$/, "")) ?? [];
    const field = key.toLowerCase();
    if (field === "user-agent") {
      // Several names in a row share the rules that follow them.
      if (!naming) groups.push({ agents: [], rules: [] });
      naming = true;
      groups.at(-1)?.agents.push(value.toLowerCase());
    } else if (field === "allow" || field === "disallow") {
      naming = false;
      // "Disallow:" with nothing after it asks for nothing.
      if (value)
        groups.at(-1)?.rules.push({ allow: field === "allow", path: value });
    }
  }
  const of = (name: string) =>
    groups.filter(({ agents }) => agents.includes(name));
  const own = product ? of(product) : [];
  return (own.length > 0 ? own : of("*")).flatMap(({ rules }) => rules);
}

/** Matches without building an expression from the provider's text. */
function matchesRule(path: string, rule: string): boolean {
  const ends = rule.endsWith("$");
  const parts = (ends ? rule.slice(0, -1) : rule).split("*");
  const [first = "", ...rest] = parts;
  if (!path.startsWith(first)) return false;
  let at = first.length;
  for (const [index, part] of rest.entries()) {
    if (ends && index === rest.length - 1)
      return path.length - part.length >= at && path.endsWith(part);
    const found = path.indexOf(part, at);
    if (found < 0) return false;
    at = found + part.length;
  }
  return !ends || at === path.length;
}

/** Whether the rules leave this address open. */
export function robotsAllow(
  rules: readonly RobotsRule[],
  url: string,
): boolean {
  const { pathname, search } = new URL(url);
  const path = pathname + search;
  let best: RobotsRule | null = null;
  for (const rule of rules) {
    if (!matchesRule(path, rule.path)) continue;
    const longer = rule.path.length - (best?.path.length ?? -1);
    if (longer > 0 || (longer === 0 && rule.allow)) best = rule;
  }
  return best?.allow ?? true;
}

/**
 * Answers for the addresses of one run. Each host's robots.txt is read once,
 * before its first page.
 */
export function robotsGate(
  userAgent: string,
): (url: string) => Promise<boolean> {
  const hosts = new Map<string, Promise<RobotsRule[]>>();
  const read = async (origin: string): Promise<RobotsRule[]> => {
    try {
      const response = await fetch(`${origin}/robots.txt`, {
        headers: { "User-Agent": userAgent },
        redirect: "follow",
        signal: AbortSignal.timeout(ROBOTS_TIMEOUT_MS),
      });
      if (response.ok) return robotsRules(await response.text(), userAgent);
      await response.body?.cancel();
    } catch (error) {
      console.warn(`[robots] ${origin}: ${getErrorMessage(error)}`);
    }
    return [];
  };
  return async (url) => {
    let origin: string;
    try {
      ({ origin } = new URL(url));
    } catch {
      return true;
    }
    const rules = hosts.get(origin) ?? read(origin);
    hosts.set(origin, rules);
    return robotsAllow(await rules, url);
  };
}

// -------------------- Token-bucket rate limiter --------------------

interface Bucket {
  tokens: number;
  capacity: number;
  refillPerMs: number;
  updatedAt: number;
}

const buckets = new Map<string, Bucket>();

export interface RateLimitConfig {
  requestsPerSecond: number;
  burst?: number;
}

/**
 * Wait until a token is available for `key` (typically a provider id or host).
 * Guarantees at most `requestsPerSecond` sustained, `burst` peak.
 */
export async function acquireRateToken(
  key: string,
  cfg: RateLimitConfig,
): Promise<void> {
  const capacity = Math.max(1, cfg.burst ?? Math.ceil(cfg.requestsPerSecond));
  const refillPerMs = cfg.requestsPerSecond / 1000;

  let b = buckets.get(key);
  if (!b) {
    b = { tokens: capacity, capacity, refillPerMs, updatedAt: Date.now() };
    buckets.set(key, b);
  } else {
    // Reset config if caller passed a different one.
    b.capacity = capacity;
    b.refillPerMs = refillPerMs;
  }

  // Loop until we can consume a token.

  while (true) {
    const now = Date.now();
    const elapsed = now - b.updatedAt;
    b.tokens = Math.min(b.capacity, b.tokens + elapsed * b.refillPerMs);
    b.updatedAt = now;
    if (b.tokens >= 1) {
      b.tokens -= 1;
      return;
    }
    const waitMs = Math.ceil((1 - b.tokens) / b.refillPerMs);
    await new Promise((r) => setTimeout(r, waitMs));
  }
}

// Sensible per-provider defaults. Providers not listed fall back to 1 req/s.
export const PROVIDER_RATE_LIMITS: Record<string, RateLimitConfig> = {
  medichecks: { requestsPerSecond: 1, burst: 2 },
  "medical-diagnosis": { requestsPerSecond: 1, burst: 2 },
  "lola-health": { requestsPerSecond: 1.5, burst: 3 }, // Shopify tolerates a bit more
  "london-medical-laboratory": { requestsPerSecond: 1, burst: 2 },
  "london-health-company": { requestsPerSecond: 1, burst: 2 },
  "goodbody-clinic": { requestsPerSecond: 1, burst: 2 },
  clinilabs: { requestsPerSecond: 1, burst: 2 },
  randox: { requestsPerSecond: 1, burst: 2 },
};

export function getProviderRateLimit(providerId: string): RateLimitConfig {
  return PROVIDER_RATE_LIMITS[providerId] ?? { requestsPerSecond: 1, burst: 1 };
}
