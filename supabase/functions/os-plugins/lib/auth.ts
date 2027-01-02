// Caller authentication for os-plugins. Two kinds of caller:
// - service: the hourly cron through public.call_edge_with_service_role,
//   which sends the service role key as its bearer token. Sync only.
// - admin: a signed-in admin with an MFA (AAL2) session, checked with
//   has_role() under the caller's own token, whose account is active.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.51.0";
import { isActiveAccount } from "../../_shared/account-status.ts";
import { logProtectedCall, logRefusedCall } from "../../_shared/audit.ts";
import { getErrorMessage } from "../../_shared/errors.ts";
import {
  authAdminProbe,
  isServiceRoleCaller,
} from "../../_shared/service-role-auth.ts";

export const FUNCTION_NAME = "os-plugins";

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export type Caller = { kind: "service" } | { kind: "admin"; userId: string };

export type AuthResult =
  { ok: true; caller: Caller } | { ok: false; response: Response };

// Audit rows record the outcome and, for admins, the account id. A refusal
// also names the network by its keyed hash, never by its address, and is
// logged once an hour for each network.
async function deny(
  req: Request,
  status: 401 | 403 | 500 | 503,
  error: string,
  reason: string,
  callerId: string | null = null,
): Promise<AuthResult> {
  await logRefusedCall({
    functionName: FUNCTION_NAME,
    req,
    callerId,
    details: { reason },
  });
  return { ok: false, response: json({ error }, status) };
}

export async function authenticate(req: Request): Promise<AuthResult> {
  const authHeader = req.headers.get("Authorization") ?? "";
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

  if (await isServiceRoleCaller(authHeader, serviceKey, authAdminProbe(url))) {
    await logProtectedCall({
      functionName: FUNCTION_NAME,
      status: "allowed",
      details: { caller: "service" },
    });
    return { ok: true, caller: { kind: "service" } };
  }

  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!/^Bearer\s/i.test(authHeader) || token === "") {
    return deny(req, 401, "Sign in as an admin to use the AI OS.", "no_token");
  }

  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (url === "" || anonKey === "") {
    console.error(`[${FUNCTION_NAME}] SUPABASE_URL or SUPABASE_ANON_KEY unset`);
    return deny(
      req,
      500,
      "The function is missing its Supabase settings.",
      "config",
    );
  }

  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } =
    await userClient.auth.getUser(token);
  const user = userData?.user ?? null;
  if (userError || !user) {
    return deny(
      req,
      401,
      "Your session has expired. Sign in again.",
      "invalid_token",
    );
  }

  // has_role() returns true for 'admin' only when this session is AAL2 (MFA),
  // so it must run with the caller's token, not the service role.
  const { data: isAdmin, error: roleError } = await userClient.rpc("has_role", {
    _user_id: user.id,
    _role: "admin",
  });
  if (roleError) {
    console.error(
      `[${FUNCTION_NAME}] has_role failed: ${getErrorMessage(roleError)}`,
    );
    return deny(
      req,
      403,
      "Could not confirm admin access.",
      "role_check_failed",
      user.id,
    );
  }
  if (isAdmin !== true) {
    return deny(
      req,
      403,
      "Admin access with multi-factor sign-in is required.",
      "not_admin_or_no_mfa",
      user.id,
    );
  }

  // has_role() does not look at the account's status, so a suspended admin
  // whose session is still open is refused here.
  let active: boolean;
  try {
    active = await isActiveAccount(
      createClient(url, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      }),
      user.id,
    );
  } catch {
    return deny(
      req,
      503,
      "Could not confirm admin access. Try again.",
      "account_status_unread",
      user.id,
    );
  }
  if (!active) {
    return deny(
      req,
      403,
      "Admin access with multi-factor sign-in is required.",
      "account_not_active",
      user.id,
    );
  }

  await logProtectedCall({
    functionName: FUNCTION_NAME,
    status: "allowed",
    callerId: user.id,
    details: { caller: "admin" },
  });
  return { ok: true, caller: { kind: "admin", userId: user.id } };
}
