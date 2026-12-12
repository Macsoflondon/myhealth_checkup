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

function messageOf(error: unknown): string {
  if (isRecord(error) && typeof error["message"] === "string") {
    return error["message"];
  }
  return typeof error === "string" ? error : "unrecognised error";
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
        detail: `Probe inconclusive: the probe password broke another password rule (${
          reasons.length ? reasons.join(", ") : "no reasons given"
        }), so the leaked-password check could not be observed.`,
      };
    }
    return {
      status: "unknown",
      detail: `Probe inconclusive: ${messageOf(error)}`,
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
    detail: "Probe inconclusive: no error and no user were returned.",
  };
}
