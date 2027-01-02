/**
 * Answers for the three files AI agents read to find our data: /llms.txt,
 * /.well-known/mcp.json and /.well-known/web-mcp.json.
 *
 * They are server routes, not files in public/, because Lovable hosting serves
 * a public file with no CORS header and no cache lifetime, and reads no header
 * file from this repository. An agent running in a browser on another site
 * could not read them.
 */
const TYPES = {
  text: "text/plain; charset=utf-8",
  json: "application/json; charset=utf-8",
} as const;

export function discoveryFile(
  body: string,
  type: keyof typeof TYPES,
  request: Request,
): Response {
  return new Response(request.method === "HEAD" ? null : body, {
    headers: {
      "content-type": TYPES[type],
      "access-control-allow-origin": "*",
      "cache-control": "public, max-age=3600",
    },
  });
}
