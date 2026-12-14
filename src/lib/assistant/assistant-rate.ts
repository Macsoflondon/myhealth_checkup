import type { SharedRateOptions } from "@/lib/server/shared-rate-limit";

/**
 * Limits for the public site assistant, applied in this order through the
 * shared database counter (public.rate_limit_hit). The assistant is public
 * by design, so these caps are what bound its cost: 10 a minute and 30 an
 * hour for each address, and 300 an hour across all visitors.
 */
export const ASSISTANT_RATE_RULES: readonly SharedRateOptions[] = [
  { endpoint: "site-assistant", limit: 10 },
  { endpoint: "site-assistant-hour", limit: 30, windowSeconds: 3600 },
  {
    endpoint: "site-assistant-global",
    limit: 300,
    windowSeconds: 3600,
    clientKey: "all-visitors",
  },
];
