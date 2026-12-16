/** Safe JSON body reading for public functions: malformed input is a 400, never a 500. */

export const INVALID_JSON_MESSAGE = "Request body must be valid JSON.";

export type JsonBody = { ok: true; value: unknown } | { ok: false };

/** Reads the body once. Never throws: an unreadable or non-JSON body is `ok: false`. */
export async function readJsonBody(req: Request): Promise<JsonBody> {
  try {
    return { ok: true, value: await req.json() };
  } catch {
    return { ok: false };
  }
}

/** Fixed 400 answer for a malformed body. Carries no detail of the parse failure. */
export function invalidJsonResponse(
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify({ error: INVALID_JSON_MESSAGE }), {
    status: 400,
    headers: { ...headers, "Content-Type": "application/json" },
  });
}
