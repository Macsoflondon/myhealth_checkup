// Admin checks for edge functions that also hold the service key.
//
// verifyAdminCaller is for a signed-in admin calling a function: a valid
// token, two-step sign-in (aal2), the admin role and an account that is not
// suspended. isActiveAdmin checks an account by id, for the recovery flow,
// where the target has no session.

import {
  createClient,
  type SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2.51.0";

type ServiceClient = SupabaseClient;

/**
 * Read the `aal` claim from an already-verified JWT. Decodes only the payload
 * segment (base64url); signature verification is done by auth.getUser().
 * Returns null when the token is malformed or carries no string `aal` claim.
 */
export function readAalClaim(jwt: string): string | null {
  const parts = jwt.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const payload: unknown = JSON.parse(atob(padded));
    if (!payload || typeof payload !== "object") return null;
    const aal = (payload as Record<string, unknown>).aal;
    return typeof aal === "string" ? aal : null;
  } catch {
    return null;
  }
}

/**
 * False for a suspended or deleted account. A user with no profile row, or no
 * status, counts as active. Throws when the lookup fails, so callers refuse.
 */
async function isActiveAccount(
  service: ServiceClient,
  userId: string,
): Promise<boolean> {
  const { data, error } = await service
    .from("user_profiles")
    .select("account_status")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  const status = (data as { account_status?: string | null } | null)
    ?.account_status;
  return status == null || status === "active";
}

/** The account holds the admin role and is not suspended or deleted. */
export async function isActiveAdmin(
  service: ServiceClient,
  userId: string,
): Promise<boolean> {
  const { data, error } = await service
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();
  if (error) throw error;
  return Boolean(data) && (await isActiveAccount(service, userId));
}

export interface AdminRefusal {
  status: 401 | 403 | 503;
  error: string;
}

/** Null when the caller may proceed, otherwise the refusal to answer with. */
export async function verifyAdminCaller(
  authHeader: string,
): Promise<AdminRefusal | null> {
  const token = /^Bearer\s+(.+)$/i.exec(authHeader)?.[1]?.trim() ?? "";
  if (!token) return { status: 401, error: "Unauthorized" };

  const url = Deno.env.get("SUPABASE_URL")!;
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  try {
    // has_role reads the caller's own token, so it runs on their client.
    const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      ...options,
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data, error } = await caller.auth.getUser(token);
    const userId = data?.user?.id;
    if (error || !userId) return { status: 401, error: "Unauthorized" };

    if (readAalClaim(token) !== "aal2")
      return { status: 403, error: "Two-step sign-in required" };

    const { data: hasRole, error: roleError } = await caller.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (roleError) throw roleError;

    const service = createClient(
      url,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      options,
    );
    if (hasRole !== true || !(await isActiveAccount(service, userId)))
      return { status: 403, error: "Admin access required" };
    return null;
  } catch {
    console.error("admin access check failed");
    return { status: 503, error: "Could not verify admin access" };
  }
}
