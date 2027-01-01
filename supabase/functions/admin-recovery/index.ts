// Break-glass recovery for admin accounts.
//
// issue:  a signed-in admin with two-step sign-in has a single-use token
//         emailed to another admin's own address.
// redeem: whoever holds that token resets the account's password, signs the
//         account out everywhere and removes its two-step devices and unused
//         backup codes. No role is granted here.
//
// One address may make ten attempts at each in an hour. Each of them leaves a
// row in protected_call_log (what was tried and why it ended as it did, never
// a token, a password or an email address), which SOC watch reads. A request
// past the ten is refused before anything is looked up, and the first such
// refusal in the hour leaves a row.
import { withAdminCors } from "../_shared/admin-cors.ts";
import { recordedRun } from "../_shared/admin-activity.ts";
import { logProtectedCall } from "../_shared/audit.ts";
import { isActiveAdmin, readAalClaim } from "../_shared/admin-access.ts";
import {
  BRAND_SENDER_NAME,
  RESEND_TEST_SENDER,
  sendEmail,
  type SendResult,
  SUPPORT_ADDRESS,
  whyNotSent,
} from "../_shared/email.ts";
import {
  hmacHex,
  ipRateKey,
  rateLimitHit,
  UNKNOWN_CLIENT_KEY,
} from "../_shared/rate-limit.ts";
import { invalidJsonResponse, readJsonBody } from "../_shared/request-body.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.51.0";
import { withInvocationLog } from "../_shared/invocation-log.ts";

const TOKEN_TTL_MINUTES = 15;
const MIN_PASSWORD_LENGTH = 12;
/** Also what alert_deliveries keeps: it names no address and no token. */
const RECOVERY_SUBJECT = "Your administrator recovery token";
/** Attempts one address may make at each action, and failed ones one account may take, in an hour. */
const ATTEMPTS_PER_HOUR = 10;
const HOUR_SECONDS = 3600;

type Action = "issue" | "redeem";
type Admin = ReturnType<typeof serviceClient>;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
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

const serviceClient = () =>
  createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );

/** Who an attempt was by and about, where the function knows it. Ids only. */
interface Parties {
  callerId?: string | null;
  targetUserId?: string | null;
}

/**
 * Answers, and leaves the attempt's row in protected_call_log. `reason` is a
 * fixed word of ours, never anything the caller typed.
 */
const finish = async (
  req: Request,
  admin: Admin,
  action: Action,
  status: number,
  body: Record<string, unknown>,
  reason: string,
  parties: Parties = {},
): Promise<Response> => {
  await logProtectedCall({
    functionName: "admin-recovery",
    client: admin,
    status: status < 300 ? "allowed" : status >= 500 ? "error" : "denied",
    req,
    callerId: parties.callerId ?? null,
    details: {
      action,
      reason,
      ...(parties.targetUserId ? { target_user_id: parties.targetUserId } : {}),
    },
  });
  return json(body, status);
};

/**
 * Counts one hit. False when the limit is passed. A counter that cannot be
 * read lets the attempt through: this function is the way back in, and a
 * token cannot be guessed.
 */
const withinLimit = async (
  admin: Admin,
  endpoint: string,
  key: string,
  limit: number,
): Promise<boolean> => {
  try {
    return await rateLimitHit(admin, endpoint, key, limit, HOUR_SECONDS);
  } catch {
    console.error("admin-recovery: an attempt limit could not be read");
    return true;
  }
};

/** The caller's address as the limiter counts it: a keyed hash, never the address. */
const addressKey = (req: Request): Promise<string> =>
  ipRateKey(req.headers, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));

/**
 * Refuses a request from an address that has used its ten attempts. Nothing
 * stops such requests from arriving, so only the first refusal in the hour is
 * logged: a row for each would let one caller fill the log.
 */
const refuseAddress = async (
  req: Request,
  admin: Admin,
  action: Action,
  address: string,
): Promise<Response> => {
  const body = {
    error:
      "Too many recovery attempts from this network. Try again in an hour.",
  };
  const first = await withinLimit(
    admin,
    `admin-recovery-${action}-refused`,
    address,
    1,
  );
  return first
    ? finish(req, admin, action, 429, body, "too_many_attempts")
    : json(body, 429);
};

/** Resolve an auth user by email using paged admin listing. */
const findUserByEmail = async (
  admin: Admin,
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
  admin: Admin,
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
const handleIssue = async (
  req: Request,
  admin: Admin,
  body: Record<string, unknown>,
): Promise<Response> => {
  const refuse = (
    status: number,
    error: string,
    reason: string,
    parties?: Parties,
  ) => finish(req, admin, "issue", status, { error }, reason, parties);

  const authHeader = req.headers.get("Authorization") ?? "";
  const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!jwt) return refuse(401, "Authentication required", "no_session");

  const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
  const caller = userData?.user;
  if (userErr || !caller)
    return refuse(401, "Authentication required", "invalid_session");
  const by = { callerId: caller.id };

  // Require an admin caller who has completed a second factor.
  // The user object has no aal field; the claim lives in the verified JWT.
  const aal = readAalClaim(jwt);
  if (!(await isActiveAdmin(admin, caller.id)))
    return refuse(403, "Admin access required", "not_an_admin", by);
  if (aal !== "aal2")
    return refuse(
      403,
      "Multi-factor authentication required to issue recovery tokens",
      "no_two_step_sign_in",
      by,
    );

  return await recordedRun("recovery_token_sent", caller.id, () =>
    emailToken(req, admin, body, caller.id),
  );
};

/** The issue itself, for an admin already checked. */
const emailToken = async (
  req: Request,
  admin: Admin,
  body: Record<string, unknown>,
  callerId: string,
): Promise<Response> => {
  const by = { callerId };
  const refuse = (
    status: number,
    error: string,
    reason: string,
    parties?: Parties,
  ) => finish(req, admin, "issue", status, { error }, reason, parties);

  const email = typeof body.email === "string" ? body.email.trim() : "";
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return refuse(400, "A valid target email is required", "no_email", by);

  const target = await findUserByEmail(admin, email);
  if (!target)
    return refuse(404, "No account found for that email", "no_account", by);
  const parties = { ...by, targetUserId: target.id };

  // Recovery restores access for existing admins; it never escalates privilege.
  if (!(await isActiveAdmin(admin, target.id)))
    return refuse(
      403,
      "Target account is not an active admin",
      "target_not_an_admin",
      parties,
    );

  // Checked before a token exists: without the key no email can leave.
  const resendKey = Deno.env.get("RESEND_API_KEY");
  if (!resendKey) {
    const error =
      "The recovery email was not sent, so no token was issued: RESEND_API_KEY is not set.";
    await recordDelivery(admin, null, error);
    return refuse(503, error, "email_not_set_up", parties);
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
      issued_by: callerId,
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
    return refuse(
      502,
      `The recovery email was not sent, so no token was issued: ${whyNotSent(result)}.`,
      "email_not_sent",
      parties,
    );
  }

  // The new token has left. The ones asked for before it end now. A token's
  // end tells which came first: each lives equally long. One asked for after
  // this one is left alone, or two requests at once would end each other's
  // token and leave the admin two emails and no way in. A token someone is
  // using at this moment ends too, so a refused password cannot give it back.
  // The end is set long past, not to this moment: a use already on its way
  // carries an earlier time and would still find the token good.
  const { error: retireErr } = await admin
    .from("admin_recovery_tokens")
    .update({ expires_at: new Date(0).toISOString() })
    .eq("target_user_id", target.id)
    .gt("expires_at", new Date().toISOString())
    .lt("expires_at", expiresAt);
  if (retireErr)
    console.error("admin-recovery: an earlier token could not be retired");

  return finish(
    req,
    admin,
    "issue",
    200,
    {
      success: true,
      delivered: true,
      expiresAt,
      expiresInMinutes: TOKEN_TTL_MINUTES,
      // True while Resend has no verified domain: the email then arrives only
      // at the address that owns the Resend account.
      from_test_address: result.sender === RESEND_TEST_SENDER,
    },
    "token_emailed",
    parties,
  );
};

/**
 * Signs an account out everywhere. False when it could not be done. The
 * sign-in service has no call for this by account id, so the database does it.
 */
const endSessions = async (admin: Admin, userId: string): Promise<boolean> => {
  const { error } = await admin.rpc("end_account_sessions", {
    p_user_id: userId,
  });
  if (error) console.error("admin-recovery: the sessions were not ended");
  return !error;
};

/**
 * REDEEM — consumes a single-use token to reset the password and clear MFA for
 * the exact account the token was minted for. No role changes occur here.
 */
const handleRedeem = async (
  req: Request,
  admin: Admin,
  body: Record<string, unknown>,
): Promise<Response> => {
  const refuse = (
    status: number,
    error: string,
    reason: string,
    parties?: Parties,
    extra: Record<string, unknown> = {},
  ) =>
    finish(req, admin, "redeem", status, { error, ...extra }, reason, parties);

  const token = typeof body.token === "string" ? body.token.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const newPassword =
    typeof body.newPassword === "string" ? body.newPassword : "";

  if (!token || !email || !newPassword)
    return refuse(400, "Invalid payload", "incomplete_request");
  if (newPassword.length < MIN_PASSWORD_LENGTH)
    return refuse(
      400,
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
      "password_too_short",
    );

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
    // Ten failed attempts on one account in an hour, whatever addresses they
    // come from. A valid token is never refused on this count: otherwise
    // anyone who knows an admin's email could block that admin's recovery.
    const account = await hmacHex(
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      `admin-recovery-account:${email.toLowerCase()}`,
    );
    if (
      !(await withinLimit(
        admin,
        "admin-recovery-redeem-account",
        account,
        ATTEMPTS_PER_HOUR,
      ))
    )
      return refuse(
        429,
        "Too many failed recovery attempts for this account. Try again in an hour.",
        "too_many_failed_attempts",
      );
    return refuse(
      401,
      "Recovery token is invalid, expired or already used",
      "invalid_token",
    );
  }
  const parties = { targetUserId: record.target_user_id };

  // Defence in depth: the account must still be an active admin at redemption time.
  if (!(await isActiveAdmin(admin, record.target_user_id)))
    return refuse(
      403,
      "Target account is not an active admin",
      "target_not_an_admin",
      parties,
    );

  // The issuer must still hold that right too. A removed issuer leaves null.
  if (!record.issued_by || !(await isActiveAdmin(admin, record.issued_by)))
    return refuse(
      403,
      "Recovery token is no longer valid. Ask for a new one.",
      "issuer_not_an_admin",
      parties,
    );

  // The network it was redeemed from, by the keyed hash the call log holds, so
  // the two can be matched. Never the address.
  const network = await addressKey(req);

  // Spend the token before the password changes, so a concurrent replay cannot
  // reuse it. Its end is checked again here: it can run out, or a newer token
  // can replace it, while the accounts are read above. Everything that can be
  // checked without it was checked above: a read that failed there leaves the
  // token as it was.
  const { data: burned, error: burnErr } = await admin
    .from("admin_recovery_tokens")
    .update({
      used_at: nowIso,
      redeemed_ip: network === UNKNOWN_CLIENT_KEY ? null : network,
    })
    .eq("id", record.id)
    .is("used_at", null)
    .gt("expires_at", new Date().toISOString())
    .select("id")
    .maybeSingle();
  if (burnErr) throw burnErr;
  if (!burned)
    return refuse(
      401,
      "Recovery token is invalid, expired or already used",
      "token_already_used",
      parties,
    );

  const { error: updErr } = await admin.auth.admin.updateUserById(
    record.target_user_id,
    {
      password: newPassword,
      email_confirm: true,
    },
  );
  if (updErr) {
    // 400 and 422: the sign-in service read the password and did not take it
    // (too long, too easy to guess, or known from a data leak). Nothing
    // changed, so the token is given back: it is the admin's only way in.
    const passwordRefused = updErr.status === 400 || updErr.status === 422;
    let kept = false;
    if (passwordRefused) {
      const { data: restored, error: restoreErr } = await admin
        .from("admin_recovery_tokens")
        .update({ used_at: null, redeemed_ip: null })
        .eq("id", record.id)
        .eq("used_at", nowIso)
        // Not one that ran out, or that a newer token replaced, meanwhile.
        .gt("expires_at", new Date().toISOString())
        .select("id")
        .maybeSingle();
      kept = !restoreErr && Boolean(restored);
    }
    const next = kept
      ? "Your token still works until it expires: choose another password."
      : "Ask for a new recovery token and try again.";
    return passwordRefused
      ? refuse(
          400,
          `That password was not accepted. It may be over 72 characters, easy to guess or known from a data leak. ${next}`,
          "password_refused",
          parties,
        )
      : refuse(
          500,
          `The password could not be changed. ${next}`,
          "password_not_changed",
          parties,
        );
  }

  // Every browser signed in before this is signed out first. When that cannot
  // be done the devices stay where they are: they go only from an account
  // nobody is signed in to.
  if (!(await endSessions(admin, record.target_user_id)))
    return refuse(
      500,
      "The password was changed, but the account could not be signed out of other browsers, so its two-step devices were left in place. Ask for a new recovery token and try again.",
      "sessions_not_ended",
      parties,
    );

  // The backup codes belonged to the devices that go now. One that stayed
  // would remove the device the admin sets up next. A used code is a record
  // and stays. A failure here must not stop the rest: the answer says so.
  const { error: codesErr } = await admin
    .from("mfa_backup_codes")
    .delete()
    .eq("user_id", record.target_user_id)
    .is("used_at", null);
  if (codesErr)
    console.error("admin-recovery: the backup codes were not removed");

  // The password is new from here on. A device that stays would still lock
  // the admin out, so each removal is checked and the answer counts what is
  // left. The token is spent either way.
  const { data: factorsData, error: listErr } =
    await admin.auth.admin.mfa.listFactors({
      userId: record.target_user_id,
    });
  if (listErr)
    return refuse(
      500,
      "The password was changed, but the two-step devices could not be read, so none was removed. Ask for a new recovery token and try again.",
      "devices_not_read",
      parties,
    );
  const factors = factorsData?.factors ?? [];
  let left = 0;
  for (const factor of factors) {
    const { error: deleteErr } = await admin.auth.admin.mfa.deleteFactor({
      userId: record.target_user_id,
      id: factor.id,
    });
    if (deleteErr) left++;
  }
  if (left > 0)
    return refuse(
      500,
      `The password was changed, but ${left} of ${factors.length} two-step devices could not be removed. Ask for a new recovery token and try again.`,
      "devices_left",
      parties,
      { factorsCleared: factors.length - left, factorsLeft: left },
    );

  // Once more: a sign-in with the old password that was under way when the
  // password changed may have opened a session after the first look.
  if (!(await endSessions(admin, record.target_user_id)))
    return refuse(
      500,
      "The password was changed and the two-step devices were removed, but the account may still be signed in on another browser. Sign in with the new password, then sign out: that signs you out everywhere.",
      "sessions_left",
      parties,
      { factorsCleared: factors.length, factorsLeft: 0 },
    );

  return finish(
    req,
    admin,
    "redeem",
    200,
    {
      success: true,
      message: codesErr
        ? "Password reset, account signed out everywhere and two-step devices removed. Your old backup codes could not be removed. Set up a new device, then make new backup codes in your account settings: that ends the old ones."
        : "Password reset, account signed out everywhere and two-step devices removed. Sign in and set up a new device.",
      factorsCleared: factors.length,
      backupCodesLeft: Boolean(codesErr),
    },
    "account_recovered",
    parties,
  );
};

Deno.serve(
  withAdminCors(
    withInvocationLog(
      "admin-recovery",
      async (req) => {
        if (req.method !== "POST")
          return json({ error: "Method not allowed" }, 405);

        // Read before any client, limit or log write: a body that is not JSON, or
        // names no action of ours, is not an attempt and leaves nothing behind.
        const parsed = await readJsonBody(req);
        if (!parsed.ok) return invalidJsonResponse({});
        const body =
          parsed.value !== null && typeof parsed.value === "object"
            ? (parsed.value as Record<string, unknown>)
            : {};
        const action = body.action;
        if (action !== "issue" && action !== "redeem")
          return json(
            { error: 'Unknown action. Expected "issue" or "redeem".' },
            400,
          );

        try {
          const admin = serviceClient();
          // Ten attempts an hour from one address at each action, counted before
          // anything is looked up. This also bounds what one address can write to
          // the log.
          const address = await addressKey(req);
          if (
            !(await withinLimit(
              admin,
              `admin-recovery-${action}`,
              address,
              ATTEMPTS_PER_HOUR,
            ))
          )
            return await refuseAddress(req, admin, action, address);
          try {
            return action === "issue"
              ? await handleIssue(req, admin, body)
              : await handleRedeem(req, admin, body);
          } catch (err) {
            console.error("admin-recovery error:", err);
            return await finish(
              req,
              admin,
              action,
              500,
              { error: "Internal error" },
              "internal_error",
            );
          }
        } catch (err) {
          console.error("admin-recovery error:", err);
          return json({ error: "Internal error" }, 500);
        }
      },
      "admins",
    ),
  ),
);
