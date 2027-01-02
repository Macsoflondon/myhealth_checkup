import { withAdminCors } from "../_shared/admin-cors.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.51.0";
import { readAalClaim } from "../_shared/admin-access.ts";
import { logProtectedCall } from "../_shared/audit.ts";
import { rateLimitHit } from "../_shared/rate-limit.ts";
import type { StoredCode } from "./codes.ts";
import { createHandler } from "./handler.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";

/**
 * Backup codes for two-step sign-in: redeem, issue and discard (handler.ts).
 * Auth: the caller's own token (verify_jwt = true in config.toml). The rows
 * are read and written with the service role: a session holds no right on a
 * code's hash.
 */
const url = Deno.env.get("SUPABASE_URL") ?? "";
const options = { auth: { autoRefreshToken: false, persistSession: false } };
const service = () =>
  createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", options);

/** The account's authenticator apps: every one, or only those in use. */
async function totpFactorIds(
  userId: string,
  verifiedOnly = false,
): Promise<string[]> {
  const { data, error } = await service().auth.admin.mfa.listFactors({
    userId,
  });
  if (error) throw error;
  return (data?.factors ?? [])
    .filter(
      (factor) =>
        factor.factor_type === "totp" &&
        (!verifiedOnly || factor.status === "verified"),
    )
    .map((factor) => factor.id);
}

Deno.serve(
  withAdminCors(
    withInvocationLog(
      "mfa-recovery",
      createHandler({
        caller: async (req) => {
          const token =
            /^Bearer\s+(.+)$/i
              .exec(req.headers.get("Authorization") ?? "")?.[1]
              ?.trim() ?? "";
          if (!token) return null;
          try {
            const { data, error } = await createClient(
              url,
              Deno.env.get("SUPABASE_ANON_KEY") ?? "",
              options,
            ).auth.getUser(token);
            if (error || !data?.user) return null;
            // The Auth server accepted the token, so its claims can be read.
            return { id: data.user.id, aal: readAalClaim(token) };
          } catch {
            return null;
          }
        },
        withinLimit: (key, userId, limit, windowSeconds) =>
          rateLimitHit(service(), key, userId, limit, windowSeconds),
        codes: async (userId) => {
          const { data, error } = await service()
            .from("mfa_backup_codes")
            .select(
              "id, code_hash, hash_algorithm, hash_iterations, hash_salt, used_at",
            )
            .eq("user_id", userId);
          if (error) throw new Error("backup codes could not be read");
          return (data ?? []) as StoredCode[];
        },
        markUsed: async (codeId) => {
          // Only an unused code is marked, so two requests cannot both use it.
          const { data, error } = await service()
            .from("mfa_backup_codes")
            .update({ used_at: new Date().toISOString() })
            .eq("id", codeId)
            .is("used_at", null)
            .select("id");
          return !error && (data ?? []).length === 1;
        },
        removeAuthenticators: async (userId) => {
          try {
            for (const id of await totpFactorIds(userId)) {
              const { error } = await service().auth.admin.mfa.deleteFactor({
                userId,
                id,
              });
              if (error) throw error;
            }
            return true;
          } catch {
            console.error("mfa-recovery: an authenticator was not removed");
            return false;
          }
        },
        hasAuthenticator: async (userId) =>
          (await totpFactorIds(userId, true)).length > 0,
        discardUnused: async (userId) => {
          const { error } = await service()
            .from("mfa_backup_codes")
            .delete()
            .eq("user_id", userId)
            .is("used_at", null);
          if (error) throw new Error("unused codes were not removed");
        },
        discardAll: async (userId) => {
          const { error } = await service()
            .from("mfa_backup_codes")
            .delete()
            .eq("user_id", userId);
          if (error) throw new Error("codes were not removed");
        },
        store: async (userId, codes) => {
          const { data, error } = await service().rpc(
            "store_mfa_backup_codes",
            {
              p_user_id: userId,
              p_codes: codes,
            },
          );
          return !error && data === codes.length;
        },
        // No address and no browser name: the account and the outcome are enough.
        log: (entry) =>
          logProtectedCall({
            functionName: "mfa-recovery",
            status: entry.status,
            callerId: entry.userId,
            details: entry.reason
              ? { action: entry.action, reason: entry.reason }
              : { action: entry.action },
          }),
      }),
      "visitors",
    ),
  ),
);
