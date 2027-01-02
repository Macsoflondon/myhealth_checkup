import { createClient } from "@supabase/supabase-js";
import type { ToolContext } from "@lovable.dev/mcp-js";
import {
  hmacHex,
  rateLimitHit,
} from "../../../supabase/functions/_shared/rate-limit";
import { fail } from "./shared";

/** Tool calls one signed-in account may make in a minute, over all tools. */
export const USER_CALLS_PER_MINUTE = 60;
const ENDPOINT = "mcp-user";

/** Resolves true while the account is within its limit. Throws on failure. */
export type UserCheck = (userId: string) => Promise<boolean>;

const countInDatabase: UserCheck = async (userId) => {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("the rate limit is not configured");
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  // The row holds a keyed hash, never the account's id.
  return rateLimitHit(
    client,
    ENDPOINT,
    await hmacHex(key, userId),
    USER_CALLS_PER_MINUTE,
  );
};

/**
 * The same tool with a limit on each account. The id comes from the token the
 * server has verified. The library offers no hook before a tool runs, so each
 * tool carries the limit. A counter that is down lets the call through: row
 * security and the admin checks do not depend on it.
 */
export function limitPerUser<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the library's own type for a tool of any input
  T extends { name: string; handler: (args: any, ctx: ToolContext) => any },
>(tool: T, check: UserCheck = countInDatabase): T {
  return {
    ...tool,
    handler: async (args: unknown, ctx: ToolContext) => {
      const userId = ctx.getUserId();
      if (userId) {
        let within = true;
        try {
          within = await check(userId);
        } catch {
          console.warn("[mcp] the limit could not be counted, call allowed");
        }
        if (!within)
          return fail(
            `Too many calls. The limit is ${USER_CALLS_PER_MINUTE} a minute for one account.`,
          );
      }
      return tool.handler(args, ctx);
    },
  };
}
