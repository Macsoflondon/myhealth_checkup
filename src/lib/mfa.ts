import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

/**
 * MFA helpers for the consumer app.
 *
 * We use Supabase's built-in TOTP MFA plus our own single-use backup codes
 * (stored hashed in `mfa_backup_codes`). Backup codes are a recovery path
 * only: the `mfa-recovery` edge function makes them, checks them and, when
 * one is redeemed, removes the user's TOTP factor so they can sign in again
 * and re-enrol from a new device.
 */

export type AalStatus = {
  currentLevel: "aal1" | "aal2" | null;
  nextLevel: "aal1" | "aal2" | null;
  /** true when the user has a verified TOTP factor but the session is only aal1 */
  stepUpRequired: boolean;
  /** id of the verified TOTP factor, if any */
  verifiedFactorId: string | null;
};

export async function getAalStatus(): Promise<AalStatus> {
  const { data: aal } =
    await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const { data: factorsData } = await supabase.auth.mfa.listFactors();
  const verified =
    factorsData?.totp?.find((f) => f.status === "verified") ?? null;
  return {
    currentLevel: (aal?.currentLevel as AalStatus["currentLevel"]) ?? null,
    nextLevel: (aal?.nextLevel as AalStatus["nextLevel"]) ?? null,
    stepUpRequired:
      !!verified && aal?.currentLevel === "aal1" && aal?.nextLevel === "aal2",
    verifiedFactorId: verified?.id ?? null,
  };
}

/**
 * Verify a 6-digit TOTP code against the user's verified factor.
 * Returns null on success, a user-friendly error message on failure.
 */
export async function verifyTotp(
  factorId: string,
  code: string,
): Promise<string | null> {
  const trimmed = code.replace(/\D/g, "").slice(0, 6);
  if (trimmed.length !== 6)
    return "Enter the 6-digit code from your authenticator app.";

  const challenge = await supabase.auth.mfa.challenge({ factorId });
  if (challenge.error || !challenge.data) {
    return "We couldn't reach the authentication service. Please try again in a moment.";
  }
  const verify = await supabase.auth.mfa.verify({
    factorId,
    challengeId: challenge.data.id,
    code: trimmed,
  });
  if (verify.error) {
    return "That code didn't match. Please open your authenticator app and try the newest code.";
  }
  if (verify.data?.access_token && verify.data?.refresh_token) {
    await supabase.auth.setSession({
      access_token: verify.data.access_token,
      refresh_token: verify.data.refresh_token,
    });
  }
  return null;
}

/** What the mfa-recovery function answers. */
interface RecoveryAnswer {
  ok: boolean;
  reason?: string;
  message?: string;
  codes?: unknown;
}

/**
 * Calls the mfa-recovery function and reads its answer, also when it refused:
 * the client reports a refusal as an error and keeps the answer in the response.
 */
async function callRecovery(
  body: Record<string, unknown>,
): Promise<RecoveryAnswer> {
  const { data, error } = await supabase.functions.invoke("mfa-recovery", {
    body,
  });
  if (!error) return (data as RecoveryAnswer | null) ?? { ok: false };
  if (error instanceof FunctionsHttpError) {
    try {
      const answer: unknown = await error.context.json();
      if (answer && typeof answer === "object")
        return { ...(answer as RecoveryAnswer), ok: false };
    } catch {
      // The answer was not JSON: fall through to the plain refusal.
    }
  }
  return { ok: false };
}

const CODES_NOT_CREATED =
  "We couldn't create your backup codes. Please try again in a moment.";

/**
 * Replace the user's backup codes with a new set.
 *
 * The mfa-recovery function makes the codes, stores each as a salted slow
 * hash and returns them once. It needs a session that has passed two-step
 * sign-in. The browser holds no write access to `mfa_backup_codes` and cannot
 * read a hash.
 */
export async function replaceBackupCodes(): Promise<string[]> {
  const answer = await callRecovery({ action: "issue" });
  if (answer.reason === "two_step_required")
    throw new Error(
      "Please complete two-step verification on this session before creating backup codes.",
    );
  if (answer.reason === "not_authenticated")
    throw new Error("Please sign in again to create backup codes.");
  if (answer.reason === "rate_limited")
    throw new Error(
      "You have made new backup codes five times. Wait 15 minutes, then try again.",
    );
  const codes = Array.isArray(answer.codes)
    ? answer.codes.filter((code): code is string => typeof code === "string")
    : [];
  if (!answer.ok || codes.length === 0) throw new Error(CODES_NOT_CREATED);
  return codes;
}

/**
 * Attempt to redeem a backup code. The `mfa-recovery` function checks the
 * code, marks it used and removes the authenticator. It allows five attempts
 * in 15 minutes. On success the caller should refresh their session.
 */
export async function redeemBackupCode(
  code: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const trimmed = code.trim();
  if (!trimmed)
    return { ok: false, message: "Enter one of your backup codes." };

  const answer = await callRecovery({ code: trimmed });
  if (!answer.ok) {
    return {
      ok: false,
      message:
        answer.message ??
        "That backup code was not accepted. Check it was entered exactly as saved, or try another.",
    };
  }
  // Force a fresh session so the client picks up the lowered AAL requirement.
  await supabase.auth.refreshSession();
  return { ok: true };
}

/**
 * Removes the account's backup codes after two-step sign-in is turned off.
 * The function keeps them while an authenticator is still in use.
 */
export async function discardBackupCodes(): Promise<boolean> {
  return (await callRecovery({ action: "discard" })).ok;
}

export interface BackupCodeStatus {
  /** Codes that can still be used. */
  unused: number;
  /** True when an unused code was made before 31/12/2026 (unsalted hash). */
  oldFormat: boolean;
}

/**
 * What the signed-in user's backup codes are, without any hash: the browser
 * may read only whether a code is used and which format it is stored in.
 * Null when the codes could not be read.
 */
export async function getBackupCodeStatus(): Promise<BackupCodeStatus | null> {
  const { data, error } = await supabase
    .from("mfa_backup_codes")
    .select("id, used_at, hash_algorithm");
  if (error) return null;
  const unused = (data ?? []).filter((code) => code.used_at === null);
  return {
    unused: unused.length,
    oldFormat: unused.some((code) => code.hash_algorithm === "sha256"),
  };
}
