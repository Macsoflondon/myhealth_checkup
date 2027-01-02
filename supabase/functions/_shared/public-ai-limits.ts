// Limits that keep the AI tools open to visitors who are not signed in (the
// owner's decision of 27/11/2026 for the test finder): 8 requests a minute
// and 30 a day from one address for each tool, and one shared ceiling of
// 1,000 paid calls in any 24 hours across every visitor and tool. Past the
// ceiling the tools answer from their own rules.
import { rateLimitHit, type RateLimitClient } from "./rate-limit.ts";

export const MINUTE_LIMIT = 8;
export const DAILY_LIMIT = 30;
export const AI_DAILY_GLOBAL_LIMIT = 1000;
export const GLOBAL_DAILY_ENDPOINT = "ai-human-context-paid-global-daily";
export const GLOBAL_DAILY_CLIENT_KEY = "all-visitors";

/**
 * Counts one hit in a rolling 24 hours, in one statement (daily_limit_hit), so
 * two requests in the same moment both count. Answers how many hits the window
 * now holds, or 0 when the limit is used up. The endpoint ends in "-daily", or
 * the hourly cleanup would drop its row. Throws when the counter fails.
 */
async function countDailyHit(
  db: RateLimitClient,
  endpoint: string,
  clientKey: string,
  limit: number,
): Promise<number> {
  const { data, error } = await db.rpc("daily_limit_hit", {
    p_endpoint: endpoint,
    p_client_key: clientKey,
    p_limit: limit,
  });
  if (error || typeof data !== "number")
    throw new Error("daily limit call failed");
  return data;
}

/** True while the caller is within a daily limit. Throws when the counter fails. */
export async function dailyLimitHit(
  db: RateLimitClient,
  endpoint: `${string}-daily`,
  clientKey: string,
  limit: number,
): Promise<boolean> {
  return (await countDailyHit(db, endpoint, clientKey, limit)) > 0;
}

/**
 * Which limit a visitor has reached on one tool, or null. A counter that
 * cannot be read lets the visitor through: the shared ceiling still bounds
 * what that can cost.
 */
export async function visitorLimitReached(
  db: RateLimitClient,
  tool: string,
  clientKey: string,
): Promise<"minute" | "day" | null> {
  try {
    if (!(await rateLimitHit(db, tool, clientKey, MINUTE_LIMIT)))
      return "minute";
  } catch {
    console.warn(`[${tool}] minute limit could not be counted`);
  }
  try {
    if (!(await dailyLimitHit(db, `${tool}-daily`, clientKey, DAILY_LIMIT)))
      return "day";
  } catch {
    console.warn(`[${tool}] daily limit could not be counted`);
  }
  return null;
}

/** unavailable: the counter could not be read, so no call may be made. */
export type Reservation = "reserved" | "full" | "unavailable";

/**
 * Takes one call from the shared ceiling. A counter that is down never leads
 * to extra spending, and is never reported as a ceiling that was reached.
 */
export async function reservePaidCall(
  db: RateLimitClient,
): Promise<Reservation> {
  let count: number;
  try {
    count = await countDailyHit(
      db,
      GLOBAL_DAILY_ENDPOINT,
      GLOBAL_DAILY_CLIENT_KEY,
      AI_DAILY_GLOBAL_LIMIT,
    );
  } catch {
    console.warn("The shared ceiling on paid AI calls could not be counted.");
    return "unavailable";
  }
  if (count === AI_DAILY_GLOBAL_LIMIT)
    console.warn(
      "The shared ceiling on paid AI calls was reached: later requests get the rule-based answer.",
    );
  return count > 0 ? "reserved" : "full";
}
