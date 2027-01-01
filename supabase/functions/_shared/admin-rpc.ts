// Runs one database function for a signed-in admin and answers the browser.
//
// The database function checks the admin role and two-step sign-in itself, so it is called with
// the admin's own token, never the service key. The check here refuses earlier, and also stops a
// suspended account.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.51.0";
import { verifyAdminCaller, type AdminRefusal } from "./admin-access.ts";
import { internalErrorResponse } from "./errors.ts";

export interface RpcAnswer {
  data: unknown;
  error: { code?: string; message: string } | null;
}

export interface AdminRpcDeps {
  verify: (authHeader: string) => Promise<AdminRefusal | null>;
  rpc: (
    authHeader: string,
    name: string,
    args: Record<string, unknown>,
  ) => Promise<RpcAnswer>;
}

export const liveAdminRpc: AdminRpcDeps = {
  verify: verifyAdminCaller,
  rpc: async (authHeader, name, args) => {
    const caller = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: authHeader } },
      },
    );
    const { data, error } = await caller.rpc(name, args);
    return { data, error };
  },
};

export function adminJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Our own functions write a sentence with a capital letter. The database uses
 * the same two codes for its own faults, in lower case, and can name a table, a
 * function or a role in them: "cannot extract elements from a scalar".
 */
const isOurSentence = (message: string) => /^[A-Z]/.test(message);

/** Refused values the database explains in plain words, safe to show. */
const REFUSED_VALUE = "22023";
const MALFORMED_VALUE = "22P02";
const NOT_ALLOWED = "42501";

export async function runAdminRpc(
  deps: AdminRpcDeps,
  context: string,
  authHeader: string,
  name: string,
  args: Record<string, unknown>,
  toBody: (data: unknown) => unknown = (data) => data,
): Promise<Response> {
  try {
    const { data, error } = await deps.rpc(authHeader, name, args);
    if (!error) return adminJson(toBody(data));
    if (error.code === REFUSED_VALUE && isOurSentence(error.message))
      return adminJson({ error: `${error.message}.` }, 400);
    if (error.code === MALFORMED_VALUE)
      return adminJson(
        { error: "A test id in the request is not valid." },
        400,
      );
    if (error.code === NOT_ALLOWED && isOurSentence(error.message))
      return adminJson({ error: `${error.message}.` }, 403);
    return internalErrorResponse(context, error, {});
  } catch (error) {
    return internalErrorResponse(context, error, {});
  }
}
