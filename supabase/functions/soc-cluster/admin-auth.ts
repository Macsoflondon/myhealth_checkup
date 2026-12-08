// Admin check for a caller's JWT.
//
// has_role must run as the caller, never with the service-role key: for the
// admin role it reads auth.jwt() ->> 'aal' and returns false unless the session
// has completed the two-step check. A service-role client carries no caller
// JWT, so the check would refuse every admin.

import { createClient } from "npm:@supabase/supabase-js@2";

export interface CallerClient {
  auth: {
    getClaims(
      token: string,
    ): Promise<{ data: { claims?: { sub?: unknown } } | null }>;
  };
  rpc(
    name: "has_role",
    args: { _user_id: string; _role: "admin" },
  ): PromiseLike<{ data: unknown; error: unknown }>;
}

export type CallerClientFactory = (
  url: string,
  key: string,
  options: {
    global: { headers: { Authorization: string } };
    auth: { persistSession: false };
  },
) => CallerClient;

const defaultFactory: CallerClientFactory = (url, key, options) =>
  createClient(url, key, options) as unknown as CallerClient;

export async function isAdminCaller(
  url: string,
  anonKey: string,
  authHeader: string,
  factory: CallerClientFactory = defaultFactory,
): Promise<boolean> {
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!bearer) return false;

  const caller = factory(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: claimsData } = await caller.auth.getClaims(bearer);
  const uid = claimsData?.claims?.sub;
  if (typeof uid !== "string" || !uid) return false;

  const { data, error } = await caller.rpc("has_role", {
    _user_id: uid,
    _role: "admin",
  });
  return !error && data === true;
}
