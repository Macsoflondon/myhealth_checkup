import { withAdminCors } from "../_shared/admin-cors.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.51.0";
import { isActiveAccount } from "../_shared/account-status.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";

interface MFAVerificationResult {
  isAdmin: boolean;
  hasMFA: boolean;
  mfaVerified: boolean;
  requiresMFA: boolean;
  userId: string | null;
  message: string;
}

const decodeJwtPayload = (token: string): Record<string, unknown> | null => {
  try {
    const [, payload] = token.split(".");
    if (!payload) return null;

    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(
      base64.length + ((4 - (base64.length % 4)) % 4),
      "=",
    );
    return JSON.parse(atob(padded));
  } catch (error) {
    console.error("Failed to decode JWT payload:", error);
    return null;
  }
};

/** The sign-in service answered, and the answer was no. */
const isRefusal = (error: { status?: number }): boolean =>
  (error.status ?? 0) >= 400 && (error.status ?? 0) < 500;

Deno.serve(
  withAdminCors(
    withInvocationLog(
      "verify-admin-mfa",
      async (req) => {
        try {
          const authHeader = req.headers.get("Authorization");
          if (!authHeader) {
            console.error("No authorization header provided");
            return new Response(
              JSON.stringify({
                error: "Unauthorized: No authorization header",
              }),
              {
                status: 401,
                headers: { "Content-Type": "application/json" },
              },
            );
          }

          const accessToken = authHeader.replace(/^Bearer\s+/i, "").trim();

          const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
          const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
          const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

          // Create client with user's token to verify identity
          const userClient = createClient(supabaseUrl, supabaseAnonKey, {
            global: { headers: { Authorization: authHeader } },
          });

          const {
            data: { user },
            error: userError,
          } = await userClient.auth.getUser();
          if (userError && !isRefusal(userError)) {
            // The sign-in service did not answer. A 401 here would make the page
            // sign the admin out.
            console.error("Sign-in service unavailable:", userError.name);
            return new Response(
              JSON.stringify({ error: "The sign-in service did not answer" }),
              {
                status: 503,
                headers: { "Content-Type": "application/json" },
              },
            );
          }
          if (userError || !user) {
            console.error("Failed to get user:", userError);
            return new Response(
              JSON.stringify({
                error: "Unauthorized: Invalid token",
              }),
              {
                status: 401,
                headers: { "Content-Type": "application/json" },
              },
            );
          }

          // Check admin role membership directly; has_role() is reserved for
          // contexts that should additionally enforce an AAL2 session.
          const adminClient = createClient(supabaseUrl, supabaseServiceKey);

          const { data: adminRoleRow, error: roleError } = await adminClient
            .from("user_roles")
            .select("role")
            .eq("user_id", user.id)
            .eq("role", "admin")
            .maybeSingle();

          if (roleError) {
            console.error("Failed to check admin role:", roleError);
            return new Response(
              JSON.stringify({
                error: "Failed to verify permissions",
              }),
              {
                status: 500,
                headers: { "Content-Type": "application/json" },
              },
            );
          }

          // A suspended or deleted account keeps no role, as has_role() rules.
          // A status that cannot be read throws: the answer is an error, never
          // "not an admin".
          const isAdmin =
            !!adminRoleRow && (await isActiveAccount(adminClient, user.id));

          // If not admin, no MFA check needed
          if (!isAdmin) {
            console.log(`User ${user.id} is not an admin`);
            return new Response(
              JSON.stringify({
                isAdmin: false,
                hasMFA: false,
                mfaVerified: false,
                requiresMFA: false,
                userId: user.id,
                message: "User is not an admin",
              } as MFAVerificationResult),
              {
                status: 200,
                headers: { "Content-Type": "application/json" },
              },
            );
          }

          // For admins, check MFA status
          const { data: mfaFactors, error: mfaError } =
            await userClient.auth.mfa.listFactors();

          if (mfaError) {
            console.error("Failed to check MFA factors:", mfaError);
            return new Response(
              JSON.stringify({
                error: "Failed to verify MFA status",
              }),
              {
                status: 500,
                headers: { "Content-Type": "application/json" },
              },
            );
          }

          // Check if user has any verified TOTP factors
          const verifiedTotpFactors =
            mfaFactors?.totp?.filter((f) => f.status === "verified") || [];
          const hasMFA = verifiedTotpFactors.length > 0;

          // Check the current session's AAL (Authenticator Assurance Level) directly
          // from the bearer token. In Edge Functions, createClient(...Authorization)
          // authenticates getUser()/listFactors(), but it does not persist a browser
          // session for auth.mfa.getAuthenticatorAssuranceLevel(), which caused the
          // admin UI to remain stuck on the MFA screen after a valid code.
          const tokenPayload = decodeJwtPayload(accessToken);
          const mfaVerified = tokenPayload?.aal === "aal2";

          const result: MFAVerificationResult = {
            isAdmin: true,
            hasMFA,
            mfaVerified,
            requiresMFA: true, // Admins always require MFA for privileged operations
            userId: user.id,
            message: hasMFA
              ? mfaVerified
                ? "Admin verified with MFA"
                : "MFA verification required for this session"
              : "MFA setup required for admin operations",
          };

          console.log(
            `Admin MFA check for ${user.id}: hasMFA=${hasMFA}, mfaVerified=${mfaVerified}`,
          );

          // Always 200: "MFA setup/step-up required" is a normal state, not an error.
          // Returning 403 made the client treat an expected response as a failure
          // (blank admin screen) and polluted error monitoring.
          return new Response(JSON.stringify(result), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        } catch (error) {
          console.error("Error in verify-admin-mfa function:", error);
          return new Response(
            JSON.stringify({
              error: "Internal server error",
            }),
            {
              status: 500,
              headers: { "Content-Type": "application/json" },
            },
          );
        }
      },
      "admins",
    ),
  ),
);
