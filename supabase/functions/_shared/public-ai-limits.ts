// Limits that keep the AI tools open to visitors who are not signed in (the
// owner's decision of 27/11/2026 for the test finder): 8 requests a minute
// and 30 a day from one address for each tool, and one shared ceiling of
// 1,000 paid calls in any 24 hours across every visitor and tool. Past the
// ceiling the tools answer from their own rules.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.51.0";
import { rateLimitHit } from "./rate-limit.ts";

export const MINUTE_LIMIT = 8;
export const DAILY_LIMIT = 30;
export const DAILY_WINDOW_MS = 24 * 60 * 60 * 1000;

export const AI_DAILY_GLOBAL_LIMIT = 1000;
export const GLOBAL_DAILY_ENDPOINT = "ai-human-context-paid-global-daily";
export const GLOBAL_DAILY_CLIENT_KEY = "all-visitors";

export interface DailyWindow {
  request_count: number;
  window_start: string;
}

export type DailyDecision =
  | { allowed: true; action: "start" }
  | { allowed: true; action: "increment"; nextCount: number }
  | { allowed: false };

/** Whether one more hit fits in a rolling 24-hour window. */
export function decideDailyWindow(
  window: DailyWindow | null,
  limit: number,
  now: number,
): DailyDecision {
  if (!window) return { allowed: true, action: "start" };
  const started = Date.parse(window.window_start);
  if (!Number.isFinite(started) || now - started >= DAILY_WINDOW_MS)
    return { allowed: true, action: "start" };
  const count = Number(window.request_count) || 0;
  return count >= limit
    ? { allowed: false }
    : { allowed: true, action: "increment", nextCount: count + 1 };
}

type StoredWindow = DailyWindow & { id: string };

async function readWindow(
  db: SupabaseClient,
  endpoint: string,
  clientKey: string,
): Promise<{ row: StoredWindow | null; failed: boolean }> {
  const { data, error } = await db
    .from("api_rate_limits")
    .select("id, request_count, window_start")
    .eq("endpoint", endpoint)
    .eq("client_key", clientKey)
    .order("window_start", { ascending: false })
    .limit(1)
    .maybeSingle();
  return { row: data as StoredWindow | null, failed: Boolean(error) };
}

/**
 * Counts one hit in a rolling window. False when the hit was not counted: the
 * window is full, the store failed or another request changed the row first.
 */
async function countHit(
  db: SupabaseClient,
  endpoint: string,
  clientKey: string,
  limit: number,
): Promise<{ allowed: boolean; count: number; failed: boolean }> {
  const { row, failed } = await readWindow(db, endpoint, clientKey);
  if (failed) return { allowed: false, count: 0, failed: true };
  const decision = decideDailyWindow(row, limit, Date.now());
  if (!decision.allowed) return { allowed: false, count: limit, failed: false };

  const count = decision.action === "start" ? 1 : decision.nextCount;
  if (!row) {
    const { error } = await db.from("api_rate_limits").insert({
      endpoint,
      client_key: clientKey,
      request_count: 1,
      window_start: new Date().toISOString(),
    });
    return { allowed: !error, count, failed: Boolean(error) };
  }
  const { data, error } = await db
    .from("api_rate_limits")
    .update({
      request_count: count,
      window_start:
        decision.action === "start"
          ? new Date().toISOString()
          : row.window_start,
    })
    .eq("id", row.id)
    .eq("request_count", Number(row.request_count))
    .select("id")
    .maybeSingle();
  const stored = !error && data !== null;
  return { allowed: stored, count, failed: !stored };
}

/**
 * Which limit a visitor has reached on one tool, or null. A counter that
 * cannot be read lets the visitor through: the shared ceiling still bounds
 * what that can cost.
 */
export async function visitorLimitReached(
  db: SupabaseClient,
  tool: string,
  clientKey: string,
): Promise<"minute" | "day" | null> {
  try {
    if (!(await rateLimitHit(db, tool, clientKey, MINUTE_LIMIT)))
      return "minute";
  } catch {
    console.warn(`[${tool}] minute limit could not be counted`);
  }
  const day = await countHit(db, `${tool}-daily`, clientKey, DAILY_LIMIT);
  return day.allowed || day.failed ? null : "day";
}

/**
 * Takes one call from the shared ceiling. A failed store or a clash with
 * another request answers false, so it can never lead to extra spending.
 */
export async function reservePaidCall(db: SupabaseClient): Promise<boolean> {
  const { allowed, count } = await countHit(
    db,
    GLOBAL_DAILY_ENDPOINT,
    GLOBAL_DAILY_CLIENT_KEY,
    AI_DAILY_GLOBAL_LIMIT,
  );
  if (allowed && count === AI_DAILY_GLOBAL_LIMIT)
    console.warn(
      "The shared ceiling on paid AI calls was reached: later requests get the rule-based answer.",
    );
  return allowed;
}
