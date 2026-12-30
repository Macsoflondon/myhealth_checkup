import { clientIp as trustedClientIp } from "../_shared/client-ip.ts";
import { isActiveAdmin, readAalClaim } from "../_shared/admin-access.ts";
import {
  BRAND_SENDER_NAME,
  RESEND_TEST_SENDER,
  sendEmail,
  type SendResult,
  SUPPORT_ADDRESS,
  whyNotSent,
} from "../_shared/email.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.51.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const TOKEN_TTL_MINUTES = 15;
const MIN_PASSWORD_LENGTH = 12;
/** Also what alert_deliveries keeps: it names no address and no token. */
const RECOVERY_SUBJECT = "Your administrator recovery token";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

/** SHA-256 hex digest — recovery tokens are only ever stored hashed. */
const sha256Hex = async (value: string): Promise<string> => {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
};

const generateToken = (): string => {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
};

const clientIp = (req: Request) => trustedClientIp(req.headers) ?? "unknown";

const serviceClient = () =>
  createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );

/** Resolve an auth user by email using paged admin listing. */
const findUserByEmail = async (
  admin: ReturnType<typeof serviceClient>,
  email: string,
): Promise<{ id: string; email: string } | null> => {
  const target = email.trim().toLowerCase();
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (error) throw error;
    const match = data.users.find((u) => u.email?.toLowerCase() === target);
    if (match?.email) return { id: match.id, email: match.email };
    if (data.users.length < 200) break;
  }
  return null;
};

/**
 * One row in alert_deliveries for each attempt to email a token, with what
 * the email service really answered. Best effort: a failed write is logged
 * and never changes the answer. It holds no address and no token.
 */
const recordDelivery = async (
  admin: ReturnType<typeof serviceClient>,
  result: SendResult | null,
  problem: string | null,
): Promise<void> => {
  const { error } = await admin.from("alert_deliveries").insert({
    alert_type: "admin_recovery",
    subject: RECOVERY_SUBJECT,
    outcome: result?.outcome ?? "failed",
    recipients: result?.accepted ?? 0,
    sender: result?.sender ?? null,
    provider_status: result?.status ?? null,
    error: problem?.slice(0, 500) ?? null,
  });
  if (error)
    console.error("admin-recovery: the delivery could not be recorded");
};

/**
 * ISSUE — an already-signed-in admin (AAL2) mints a short-lived, single-use
 * recovery token for another existing admin account. The token leaves only
 * by email to that account's address: the issuing admin never sees it.
 */
const handleIssue = async (req: Request, body: Record<string, unknown>) => {
  const authHeader = req.headers.get("Authorization") ?? "";
  const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!jwt) return json({ error: "Authentication required" }, 401);

  const admin = serviceClient();

  const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
  const caller = userData?.user;
  if (userErr || !caller)
    return json({ error: "Authentication required" }, 401);

  // Require an admin caller who has completed a second factor.
  // The user object has no aal field; the claim lives in the verified JWT.
  const aal = readAalClaim(jwt);
  if (!(await isActiveAdmin(admin, caller.id))) {
    return json({ error: "Admin access required" }, 403);
  }
  if (aal !== "aal2") {
    return json(
      {
        error: "Multi-factor authentication required to issue recovery tokens",
      },
      403,
    );
  }

  const email = typeof body.email === "string" ? body.email.trim() : "";
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: "A valid target email is required" }, 400);
  }

  const target = await findUserByEmail(admin, email);
  if (!target) return json({ error: "No account found for that email" }, 404);

  // Recovery restores access for existing admins; it never escalates privilege.
  if (!(await isActiveAdmin(admin, target.id))) {
    return json({ error: "Target account is not an active admin" }, 403);
  }

  // Checked before a token exists: without the key no email can leave.
  const resendKey = Deno.env.get("RESEND_API_KEY");
  if (!resendKey) {
    const error =
      "The recovery email was not sent, so no token was issued: RESEND_API_KEY is not set.";
    await recordDelivery(admin, null, error);
    return json({ error }, 503);
  }

  const token = generateToken();
  const tokenHash = await sha256Hex(token);
  const expiresAt = new Date(
    Date.now() + TOKEN_TTL_MINUTES * 60_000,
  ).toISOString();

  // A token the account already holds stays valid until this one has left:
  // a refused email must not cost the admin the token that did arrive.
  const { error: insertErr } = await admin
    .from("admin_recovery_tokens")
    .insert({
      token_hash: tokenHash,
      target_user_id: target.id,
      target_email: target.email,
      issued_by: caller.id,
      expires_at: expiresAt,
    });
  if (insertErr) throw insertErr;

  // Deliver the token ONLY to the target account's registered email address,
  // so the issuing admin never sees it and cannot take over the account. The
  // shared sender gives each request a time limit, tries a busy service once
  // more and reports what the email service really answered.
  const result = await sendEmail(
    {
      to: [target.email],
      subject: RECOVERY_SUBJECT,
      text: `Another administrator asked for a recovery token for your YourHealth Checkup admin account.\n\nToken: ${token}\n\nIt works once, for ${TOKEN_TTL_MINUTES} minutes, at https://myhealthcheckup.co.uk/admin/recovery. It resets your password and removes your two-step devices.\n\nIf you did not expect this email, tell the other administrators now.`,
    },
    { apiKey: resendKey, from: SUPPORT_ADDRESS, fromName: BRAND_SENDER_NAME },
  );
  await recordDelivery(admin, result, result.error);

  if (result.outcome !== "sent") {
    // Nobody received this token, so it must never work.
    const { error: burnErr } = await admin
      .from("admin_recovery_tokens")
      .update({ used_at: new Date().toISOString() })
      .eq("token_hash", tokenHash);
    if (burnErr)
      console.error("admin-recovery: the unsent token could not be cancelled");
    console.error("admin-recovery: the recovery email was not sent");
    return json(
      {
        error: `The recovery email was not sent, so no token was issued: ${whyNotSent(result)}.`,
      },
      502,
    );
  }

  // The new token has left. Only it may work from now on.
  const { error: retireErr } = await admin
    .from("admin_recovery_tokens")
    .update({ used_at: new Date().toISOString() })
    .eq("target_user_id", target.id)
    .is("used_at", null)
    .neq("token_hash", tokenHash);
  if (retireErr)
    console.error("admin-recovery: an earlier token could not be retired");

  return json({
    success: true,
    delivered: true,
    expiresAt,
    expiresInMinutes: TOKEN_TTL_MINUTES,
    // True while Resend has no verified domain: the email then arrives only
    // at the address that owns the Resend account.
    from_test_address: result.sender === RESEND_TEST_SENDER,
  });
};

/**
 * REDEEM — consumes a single-use token to reset the password and clear MFA for
 * the exact account the token was minted for. No role changes occur here.
 */
const handleRedeem = async (req: Request, body: Record<string, unknown>) => {
  const token = typeof body.token === "string" ? body.token.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const newPassword =
    typeof body.newPassword === "string" ? body.newPassword : "";

  if (!token || !email || !newPassword)
    return json({ error: "Invalid payload" }, 400);
  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    return json(
      { error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` },
      400,
    );
  }

  const admin = serviceClient();
  const nowIso = new Date().toISOString();

  const { data: record, error: lookupErr } = await admin
    .from("admin_recovery_tokens")
    .select("id, target_user_id, target_email, issued_by, expires_at, used_at")
    .eq("token_hash", await sha256Hex(token))
    .maybeSingle();
  if (lookupErr) throw lookupErr;

  const invalid =
    !record ||
    record.used_at !== null ||
    new Date(record.expires_at).getTime() <= Date.now() ||
    record.target_email.toLowerCase() !== email.toLowerCase();

  if (invalid) {
    return json(
      { error: "Recovery token is invalid, expired or already used" },
      401,
    );
  }

  // Burn the token first so a concurrent replay cannot reuse it.
  const { data: burned, error: burnErr } = await admin
    .from("admin_recovery_tokens")
    .update({ used_at: nowIso, redeemed_ip: clientIp(req) })
    .eq("id", record.id)
    .is("used_at", null)
    .select("id")
    .maybeSingle();
  if (burnErr) throw burnErr;
  if (!burned)
    return json(
      { error: "Recovery token is invalid, expired or already used" },
      401,
    );

  // Defence in depth: the account must still be an active admin at redemption time.
  if (!(await isActiveAdmin(admin, record.target_user_id))) {
    return json({ error: "Target account is not an active admin" }, 403);
  }

  // The issuer must still hold that right too. A removed issuer leaves null.
  if (!record.issued_by || !(await isActiveAdmin(admin, record.issued_by))) {
    return json(
      { error: "Recovery token is no longer valid. Ask for a new one." },
      403,
    );
  }

  const { error: updErr } = await admin.auth.admin.updateUserById(
    record.target_user_id,
    {
      password: newPassword,
      email_confirm: true,
    },
  );
  if (updErr) throw updErr;

  const { data: factorsData } = await admin.auth.admin.mfa.listFactors({
    userId: record.target_user_id,
  });
  const factors = factorsData?.factors ?? [];
  for (const factor of factors) {
    await admin.auth.admin.mfa.deleteFactor({
      userId: record.target_user_id,
      id: factor.id,
    });
  }

  return json({
    success: true,
    message:
      "Password reset and MFA factors cleared. Re-enrol MFA after signing in.",
    factorsCleared: factors.length,
  });
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const body = (await req.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    const action = typeof body.action === "string" ? body.action : "";

    if (action === "issue") return await handleIssue(req, body);
    if (action === "redeem") return await handleRedeem(req, body);

    return json(
      { error: 'Unknown action. Expected "issue" or "redeem".' },
      400,
    );
  } catch (err) {
    console.error("admin-recovery error:", err);
    return json({ error: "Internal error" }, 500);
  }
});
