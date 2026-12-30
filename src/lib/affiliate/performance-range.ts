import { addDays, londonToday } from "@/lib/os/range";

/** affiliate_performance refuses a longer range. */
const MAX_DAYS = 400;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** The 30 UK calendar days ending today. */
export function defaultPerformanceRange(now: Date = new Date()): {
  from: string;
  to: string;
} {
  const to = londonToday(now);
  return { from: addDays(to, -29), to };
}

/** What an admin should change about the dates, or null when they can be read. */
export function rangeProblem(from: string, to: string): string | null {
  if (!DAY_RE.test(from) || !DAY_RE.test(to))
    return "Choose a From date and a To date.";
  if (from > to) return "Choose a From date on or before the To date.";
  if (addDays(from, MAX_DAYS) <= to) return `Choose at most ${MAX_DAYS} days.`;
  return null;
}
