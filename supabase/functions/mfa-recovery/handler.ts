// Backup codes for two-step sign-in, as the account pages call them.
//
// redeem   (body { code })  a person who lost their authenticator signs in
//          with their password and types one code. A right, unused code
//          removes every authenticator from the account, so they can set up a
//          new one. The code is kept, marked as used.
// issue    makes a new set of ten codes and returns them once. Needs a
//          session that has passed two-step sign-in.
// discard  removes the codes of an account that has no authenticator left.
//
// Until 31/12/2026 redeeming had no limit on attempts, left no record and
// deleted the code it used.
import { corsHeaders } from "../_shared/cors.ts";
import { readJsonBody } from "../_shared/request-body.ts";
import {
  CODES_PER_SET,
  displayCode,
  findCode,
  generateCode,
  hashNewCode,
  normaliseCode,
  type NewCodeHash,
  type StoredCode,
} from "./codes.ts";

/** Five tries in fifteen minutes for one account, right or wrong. */
export const ATTEMPT_LIMIT = 5;
export const ATTEMPT_WINDOW_SECONDS = 900;
export const REDEEM_LIMIT_KEY = "mfa-recovery-redeem";
export const ISSUE_LIMIT_KEY = "mfa-recovery-issue";

export interface Caller {
  id: string;
  /** The two-step level of the caller's verified token. */
  aal: string | null;
}

export interface RecoveryLogEntry {
  userId: string;
  status: "allowed" | "denied" | "error";
  action: "redeem" | "issue" | "discard";
  /** Why it was refused or failed. Never a code. */
  reason?: string;
}

export interface RecoveryDeps {
  /** The signed-in caller, from a token the Auth server accepts, or null. */
  caller: (req: Request) => Promise<Caller | null>;
  /** Counts one attempt. False when over the limit. Throws when it cannot count. */
  withinLimit: (
    key: string,
    userId: string,
    limit: number,
    windowSeconds: number,
  ) => Promise<boolean>;
  /** Every code of the account, used or not. Throws when it cannot read. */
  codes: (userId: string) => Promise<StoredCode[]>;
  /** Marks one code used. False when it was already used. */
  markUsed: (codeId: string) => Promise<boolean>;
  /** Removes every authenticator of the account. False when it failed. */
  removeAuthenticators: (userId: string) => Promise<boolean>;
  /** True while the account has an authenticator in use. */
  hasAuthenticator: (userId: string) => Promise<boolean>;
  /** Deletes the account's unused codes; a used code stays as the record. */
  discardUnused: (userId: string) => Promise<void>;
  discardAll: (userId: string) => Promise<void>;
  /** Replaces the account's codes. False when nothing was stored. */
  store: (userId: string, codes: NewCodeHash[]) => Promise<boolean>;
  log: (entry: RecoveryLogEntry) => Promise<void>;
  /** PBKDF2 iterations for new codes, when set above the default. */
  iterations?: number;
}

const answer = (status: number, body: Record<string, unknown>): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      // An answer can hold new codes: no cache may keep it.
      "Cache-Control": "no-store",
    },
  });

const refuse = (status: number, message: string, reason: string): Response =>
  answer(status, { ok: false, reason, message });

const TOO_MANY = "Too many attempts. Wait 15 minutes, then try again.";
const NOT_CHECKED = "We could not check that code. Try again.";

/** True when the attempt may go on, otherwise the refusal to answer with. */
async function limited(
  deps: RecoveryDeps,
  key: string,
  caller: Caller,
  action: RecoveryLogEntry["action"],
): Promise<Response | null> {
  let allowed: boolean;
  try {
    allowed = await deps.withinLimit(
      key,
      caller.id,
      ATTEMPT_LIMIT,
      ATTEMPT_WINDOW_SECONDS,
    );
  } catch {
    // Without a count there is no limit, so the attempt is not made.
    await deps.log({
      userId: caller.id,
      status: "error",
      action,
      reason: "limit_unavailable",
    });
    return refuse(503, NOT_CHECKED, "limit_unavailable");
  }
  if (allowed) return null;
  await deps.log({
    userId: caller.id,
    status: "denied",
    action,
    reason: "rate_limited",
  });
  return refuse(429, TOO_MANY, "rate_limited");
}

async function redeem(
  deps: RecoveryDeps,
  caller: Caller,
  typed: unknown,
): Promise<Response> {
  const denied = async (reason: string, message: string) => {
    await deps.log({
      userId: caller.id,
      status: "denied",
      action: "redeem",
      reason,
    });
    return refuse(400, message, reason);
  };
  const failed = async (reason: string, message: string) => {
    await deps.log({
      userId: caller.id,
      status: "error",
      action: "redeem",
      reason,
    });
    return refuse(500, message, reason);
  };

  // Counted before the code is looked at: a guess costs an attempt whatever
  // its shape.
  const over = await limited(deps, REDEEM_LIMIT_KEY, caller, "redeem");
  if (over) return over;

  const code = typeof typed === "string" ? normaliseCode(typed) : null;
  if (!code) return denied("wrong_code", "We do not recognise that code.");

  let stored: StoredCode[];
  try {
    stored = await deps.codes(caller.id);
  } catch {
    return failed("codes_unreadable", NOT_CHECKED);
  }
  const match = await findCode(stored, code);
  if (!match) return denied("wrong_code", "We do not recognise that code.");
  if (match.used_at || !(await deps.markUsed(match.id)))
    return denied("already_used", "You have already used that backup code.");

  if (!(await deps.removeAuthenticators(caller.id)))
    return failed(
      "authenticator_not_removed",
      "We couldn't reset your authenticator. Please contact support.",
    );

  // The other codes belonged to the authenticator that is now gone.
  try {
    await deps.discardUnused(caller.id);
  } catch {
    console.error("mfa-recovery: unused codes were not removed");
  }
  await deps.log({ userId: caller.id, status: "allowed", action: "redeem" });
  return answer(200, {
    ok: true,
    message:
      "We have reset two-step verification. Sign in again, then set up a new authenticator app in your account settings.",
  });
}

async function issue(deps: RecoveryDeps, caller: Caller): Promise<Response> {
  if (caller.aal !== "aal2") {
    await deps.log({
      userId: caller.id,
      status: "denied",
      action: "issue",
      reason: "two_step_required",
    });
    return refuse(
      403,
      "Complete two-step verification on this session before you create backup codes.",
      "two_step_required",
    );
  }
  const over = await limited(deps, ISSUE_LIMIT_KEY, caller, "issue");
  if (over) return over;

  const codes = new Set<string>();
  while (codes.size < CODES_PER_SET) codes.add(generateCode());
  const hashes: NewCodeHash[] = [];
  for (const code of codes)
    hashes.push(await hashNewCode(code, deps.iterations));

  let stored = false;
  try {
    stored = await deps.store(caller.id, hashes);
  } catch {
    stored = false;
  }
  if (!stored) {
    await deps.log({
      userId: caller.id,
      status: "error",
      action: "issue",
      reason: "codes_not_stored",
    });
    return refuse(
      500,
      "We couldn't create your backup codes. Please try again in a moment.",
      "codes_not_stored",
    );
  }
  await deps.log({ userId: caller.id, status: "allowed", action: "issue" });
  return answer(200, { ok: true, codes: [...codes].map(displayCode) });
}

async function discard(deps: RecoveryDeps, caller: Caller): Promise<Response> {
  try {
    if (await deps.hasAuthenticator(caller.id))
      return refuse(
        409,
        "Two-step verification is still on, so we kept your backup codes.",
        "authenticator_present",
      );
    await deps.discardAll(caller.id);
  } catch {
    await deps.log({
      userId: caller.id,
      status: "error",
      action: "discard",
      reason: "codes_not_removed",
    });
    return refuse(
      500,
      "We could not remove your backup codes.",
      "codes_not_removed",
    );
  }
  await deps.log({ userId: caller.id, status: "allowed", action: "discard" });
  return answer(200, { ok: true });
}

export function createHandler(deps: RecoveryDeps) {
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS")
      return new Response(null, { headers: corsHeaders });
    if (req.method !== "POST")
      return refuse(405, "Method not allowed", "method_not_allowed");

    const caller = await deps.caller(req);
    if (!caller) return refuse(401, "Not authenticated", "not_authenticated");

    const body = await readJsonBody(req);
    const sent =
      body.ok && typeof body.value === "object" && body.value !== null
        ? (body.value as Record<string, unknown>)
        : null;
    if (!sent) return refuse(400, "Bad request", "bad_request");

    // A page published before 31/12/2026 sends { code } with no action.
    const action = sent["action"] ?? "redeem";
    if (action === "redeem") return redeem(deps, caller, sent["code"]);
    if (action === "issue") return issue(deps, caller);
    if (action === "discard") return discard(deps, caller);
    return refuse(400, "Bad request", "bad_request");
  };
}
