import type { SharedRateOptions } from "@/lib/server/shared-rate-limit";

/**
 * Limits for the public site assistant, applied in this order through the
 * shared database counter (public.rate_limit_hit). The assistant is public
 * by design, so these caps are what bound its cost: 10 a minute, 30 an hour
 * and 100 a day for each address, and 300 an hour across all visitors. Without
 * the daily one, a single address could use most of the day's 1,000 replies.
 */
export const ASSISTANT_RATE_RULES: readonly SharedRateOptions[] = [
  { endpoint: "site-assistant", limit: 10 },
  {
    endpoint: "site-assistant-daily",
    limit: 30,
    windowSeconds: 3600,
    perDay: 100,
  },
  {
    endpoint: "site-assistant-global",
    limit: 300,
    windowSeconds: 3600,
    clientKey: "all-visitors",
  },
];
