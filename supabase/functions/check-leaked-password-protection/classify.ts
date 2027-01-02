/**
 * Pure classification of the leaked-password probe's outcome, kept apart from
 * the handler so it can be unit-tested without a network call.
 */
export type Status = "enabled" | "disabled" | "unknown";

export interface ProbeOutcome {
  /** Error returned by `auth.admin.createUser`, if any. */
  error: unknown;
  /** Id of the probe user, when one was created. */
  userId: string | null | undefined;
}

export interface ProbeClassification {
  status: Status;
  detail: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isWeakPasswordError(error: Record<string, unknown>): boolean {
  return (
    error["code"] === "weak_password" ||
    error["name"] === "AuthWeakPasswordError"
  );
}

function weakPasswordReasons(error: Record<string, unknown>): string[] {
  const reasons = error["reasons"];
  return Array.isArray(reasons)
    ? reasons.filter((r): r is string => typeof r === "string")
    : [];
}

/**
 * The service's code for its refusal, a fixed word such as "signup_disabled".
 * Never its message, or the runtime's when no answer came.
 */
function codeOf(error: unknown): string | null {
  const code = isRecord(error) ? error["code"] : null;
  return typeof code === "string" && /^[a-z_]{1,60}$/.test(code) ? code : null;
}

export function classifyProbe(outcome: ProbeOutcome): ProbeClassification {
  const { error, userId } = outcome;

  if (error) {
    if (isRecord(error) && isWeakPasswordError(error)) {
      const reasons = weakPasswordReasons(error);
      if (reasons.includes("pwned")) {
        return {
          status: "enabled",
          detail:
            "The sign-in server rejected a known-leaked password. Leaked password protection is on.",
        };
      }
      return {
        status: "unknown",
        detail: `We cannot tell. The test password broke another password rule (${
          reasons.length ? reasons.join(", ") : "no reasons given"
        }), so the sign-in server did not reach the leaked password check.`,
      };
    }
    const code = codeOf(error);
    return {
      status: "unknown",
      detail: code
        ? `We cannot tell. The sign-in server refused the test account (${code}).`
        : "We cannot tell. The sign-in server did not answer the test. Try again.",
    };
  }

  if (userId) {
    return {
      status: "disabled",
      detail:
        "The sign-in server accepted a known-leaked password. Leaked password protection is off.",
    };
  }

  return {
    status: "unknown",
    detail:
      "We cannot tell. The sign-in server gave no usable answer. Try again.",
  };
}
