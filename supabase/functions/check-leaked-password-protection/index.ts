/**
 * Probes whether Supabase Auth's "Leaked Password Protection" (HaveIBeenPwned
 * integration) is enabled on this project.
 *
 * Method: with the service-role client, call `auth.admin.createUser` for an
 * ephemeral address with a known-leaked password ("Password123!"). GoTrue runs
 * the same password strength check, HaveIBeenPwned included, on admin-created
 * users with a plaintext password. With the protection on it answers
 * `weak_password` with `reasons: ["pwned"]` and creates nothing. With it off a
 * probe user is created, and is deleted at once; a failed delete is reported
 * in the result with the probe user id so a leftover account is visible.
 *
 * Changed 12/12/2026: the probe used the public `auth.signUp`. Public sign-up
 * is now switched off, so GoTrue refused every call with `signup_disabled`
 * before it looked at the password and the probe always reported "unknown".
 * The admin API ignores the sign-up switch.
 *
 * The probe password meets the length and character rules, so a
 * `weak_password` answer without "pwned" means another rule changed; that is
 * reported as "unknown" with the reasons (see `classify.ts`).
 *
 * Auth: requires the caller to have the `admin` role (checked through the
 * user-scoped client, so two-step sign-in applies).
 */
import { withAdminCors } from "../_shared/admin-cors.ts";
import {
  createClient,
  type SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { classifyProbe, type Status } from "./classify.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import { recordedRun } from "../_shared/admin-activity.ts";

interface ProbeResult {
  status: Status;
  detail: string;
  checked_at: string;
}

/** Probes through the admin API with a known-leaked password. */
async function probe(admin: SupabaseClient): Promise<Response> {
  // Random ephemeral email so we never collide with a real account.
  const probeEmail = `lpp-probe-${crypto.randomUUID()}@probe.invalid`;
  const probePassword = "Password123!"; // appears in HIBP breach lists

  const { data: created, error: createErr } = await admin.auth.admin.createUser(
    { email: probeEmail, password: probePassword, email_confirm: false },
  );

  const probeUserId = created?.user?.id ?? null;
  const classification = classifyProbe({
    error: createErr,
    userId: probeUserId,
  });
  if (classification.status === "unknown")
    console.error("leaked password check: not observed", createErr);
  let detail = classification.detail;

  // Never leave the probe account behind, whatever the classification.
  if (probeUserId) {
    const { error: deleteErr } = await admin.auth.admin.deleteUser(probeUserId);
    if (deleteErr) {
      console.error("leaked password check: delete failed", deleteErr);
      detail += ` The probe user ${probeUserId} could not be deleted and must be removed by hand.`;
    }
  }

  const result: ProbeResult = {
    status: classification.status,
    detail,
    checked_at: new Date().toISOString(),
  };
  return json(result, 200);
}

Deno.serve(
  withAdminCors(
    withInvocationLog(
      "check-leaked-password-protection",
      async (req) => {
        try {
          const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
          const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
          const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

          // --- 1. Verify caller is an admin -------------------------------------
          const authHeader = req.headers.get("Authorization") ?? "";
          const token = authHeader.replace("Bearer ", "").trim();
          if (!token) {
            return json({ error: "Missing Authorization header" }, 401);
          }

          const userClient = createClient(SUPABASE_URL, ANON_KEY, {
            global: { headers: { Authorization: `Bearer ${token}` } },
          });
          const { data: userData, error: userErr } =
            await userClient.auth.getUser();
          if (userErr || !userData.user) {
            return json({ error: "Invalid session" }, 401);
          }

          const admin = createClient(SUPABASE_URL, SERVICE_ROLE);
          // Use has_role RPC via user-scoped client so AAL2/MFA is enforced.
          const { data: isAdmin, error: roleErr } = await userClient.rpc(
            "has_role",
            {
              _user_id: userData.user.id,
              _role: "admin",
            },
          );
          if (roleErr || !isAdmin) {
            return json({ error: "Forbidden: admin role required" }, 403);
          }

          return await recordedRun(
            "leaked_password_tested",
            userData.user.id,
            () => probe(admin),
          );
        } catch (err) {
          console.error("leaked password check failed", err);
          return json(
            {
              status: "unknown" as Status,
              detail: "The check did not finish. Try again.",
              error: "The check did not finish. Try again.",
              checked_at: new Date().toISOString(),
            },
            500,
          );
        }
      },
      "admins",
    ),
  ),
);

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
