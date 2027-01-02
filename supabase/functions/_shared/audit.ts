// Shared audit-logging helper for protected edge functions.
// Writes to public.protected_call_log via the service role (bypasses RLS).
// The caller's network is stored as the keyed hash the rate limiter uses,
// never as an address: the database refuses anything else in that column. The
// caller's browser name is not stored: no screen shows it, and with a time it
// helps to single a visitor out.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.51.0";
import {
  ipRateKey,
  type RateLimitClient,
  rateLimitHit,
  UNKNOWN_CLIENT_KEY,
} from "./rate-limit.ts";

export type ProtectedCallStatus = "allowed" | "denied" | "error";

export interface LogProtectedCallArgs {
  functionName: string;
  status: ProtectedCallStatus;
  req?: Request;
  callerId?: string | null;
  details?: Record<string, unknown>;
  /** The caller's own service-role client, when it already has one. */
  client?: ServiceWriter;
}

/** Kept loose so a client from either supabase-js build fits. */
interface ServiceWriter {
  from(table: string): unknown;
}
interface LogTable {
  insert(row: Record<string, unknown>): PromiseLike<{ error: unknown }>;
}

let _client: ReturnType<typeof createClient> | null = null;
function client() {
  if (_client) return _client;
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return null;
  _client = createClient(url, key);
  return _client;
}

/** A keyed hash of the caller's network, or null when it is not known. */
async function networkHash(req: Request | undefined): Promise<string | null> {
  if (!req) return null;
  const key = await ipRateKey(
    req.headers,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
  );
  return key === UNKNOWN_CLIENT_KEY ? null : key;
}

export async function logProtectedCall(
  args: LogProtectedCallArgs,
): Promise<void> {
  try {
    const c: ServiceWriter | null = args.client ?? client();
    if (!c) return;
    // A network that cannot be hashed must not cost the row.
    const network = await networkHash(args.req).catch(() => null);
    const { error } = await (c.from("protected_call_log") as LogTable).insert({
      caller_id: args.callerId ?? null,
      function_name: args.functionName,
      status: args.status,
      ip_address: network,
      details: args.details ?? null,
    });
    // supabase-js answers with the error instead of throwing it.
    if (error) console.error(`${args.functionName}: the call was not recorded`);
  } catch (e) {
    // Never let audit failures break the function
    console.error(
      "logProtectedCall failed:",
      e instanceof Error ? e.message : String(e),
    );
  }
}

/**
 * Logs a refused call: at most one row an hour for each network and function.
 * Anyone can send refused calls without end, so a row for each would let one
 * caller fill the log. A function that already limits how many attempts it
 * reads (admin-recovery, mfa-recovery) logs each with logProtectedCall.
 * When the counter cannot be read the row is written: an unseen refusal is
 * worse than a repeated one.
 */
export async function logRefusedCall(
  args: Omit<LogProtectedCallArgs, "status" | "req"> & { req: Request },
): Promise<void> {
  try {
    const c = (args.client ?? client()) as RateLimitClient | null;
    if (c) {
      const network = await ipRateKey(
        args.req.headers,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
      );
      const first = await rateLimitHit(
        c,
        `${args.functionName}-refused-log`,
        network,
        1,
        3600,
      );
      if (!first) return;
    }
  } catch {
    console.error(`${args.functionName}: the refusal limit could not be read`);
  }
  await logProtectedCall({ ...args, status: "denied" });
}
