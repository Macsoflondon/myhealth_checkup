/**
 * CORS for functions only an admin's browser calls. The answer names the
 * caller's origin when it is the site or this project's own preview, and
 * leaves the header out for any other origin, so a browser will not hand the
 * answer to another site. The sign-in check is what protects the function:
 * this only narrows who can read it.
 */
import { corsHeaders } from "./cors.ts";

const PROJECT = "37e227e1-0d67-4515-b064-99c243036534";
const ORIGINS: readonly RegExp[] = [
  /^https:\/\/(www\.)?myhealthcheckup\.co\.uk$/,
  /^https:\/\/myhealthcheckup\.lovable\.app$/,
  // Lovable's preview of this project, and no other project's.
  new RegExp(
    `^https://([a-z0-9-]+--)?${PROJECT}(-dev)?\\.(lovable\\.app|lovableproject\\.com)$`,
  ),
  /^http:\/\/(localhost|127\.0\.0\.1):\d+$/,
];

export const isAdminOrigin = (origin: string | null): boolean =>
  origin !== null && ORIGINS.some((allowed) => allowed.test(origin));

export function adminCorsHeaders(req: Request): Record<string, string> {
  const { "Access-Control-Allow-Origin": _any, ...rest } = corsHeaders;
  const origin = req.headers.get("origin");
  return {
    ...rest,
    Vary: "Origin",
    ...(origin !== null && isAdminOrigin(origin)
      ? { "Access-Control-Allow-Origin": origin }
      : {}),
  };
}

/** Answers preflights and puts the headers on every answer of the handler. */
export function withAdminCors(
  handler: (req: Request) => Promise<Response>,
): (req: Request) => Promise<Response> {
  return async (req) => {
    const cors = adminCorsHeaders(req);
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    const response = await handler(req);
    const headers = new Headers(response.headers);
    headers.delete("Access-Control-Allow-Origin");
    for (const [name, value] of Object.entries(cors)) headers.set(name, value);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  };
}
