// Service-role check shared by functions that accept the service role only
// (security-alert-notify, promote-provider-tests).
//
// The site server and an edge function do not always hold the same
// service-role key string: both are valid keys for this project, issued at
// different times. A bearer equal to the function's own key passes at once.
// Any other bearer passes only when it is a JWT claiming the service_role AND
// the Auth admin API accepts it, which it does for a genuine service-role key
// only. A forged token fails that check because its signature is wrong.

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** The role a JWT claims, unverified, or null when it is not a JWT. */
export function claimedRole(token: string): string | null {
  const part = token.split(".")[1];
  if (!part || token.split(".").length !== 3) return null;
  try {
    const padded = part.replace(/-/g, "+").replace(/_/g, "/");
    const payload: unknown = JSON.parse(
      atob(padded + "=".repeat((4 - (padded.length % 4)) % 4)),
    );
    const role =
      payload !== null && typeof payload === "object"
        ? (payload as Record<string, unknown>)["role"]
        : null;
    return typeof role === "string" ? role : null;
  } catch {
    return null;
  }
}

/** Asks the Auth admin API whether it accepts the token. Service role only. */
export type AdminProbe = (token: string) => Promise<boolean>;

export function authAdminProbe(supabaseUrl: string): AdminProbe {
  return async (token) => {
    try {
      const res = await fetch(
        `${supabaseUrl}/auth/v1/admin/users?page=1&per_page=1`,
        {
          headers: { apikey: token, Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(8_000),
        },
      );
      // The body is never read: only the status matters.
      await res.body?.cancel();
      return res.status === 200;
    } catch {
      return false;
    }
  };
}

export async function isServiceRoleCaller(
  authHeader: string,
  ownKey: string | undefined,
  probe: AdminProbe,
): Promise<boolean> {
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!bearer || !ownKey) return false;
  if (constantTimeEqual(bearer, ownKey)) return true;
  if (claimedRole(bearer) !== "service_role") return false;
  return await probe(bearer);
}
