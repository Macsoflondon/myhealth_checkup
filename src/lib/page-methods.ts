/**
 * Page routes answer GET and HEAD only. Server functions, /api routes and
 * platform or framework paths keep their own method handling.
 */
export const PAGE_ALLOW_HEADER = "GET, HEAD";

const EXEMPT_PREFIXES = ["/api/", "/_", "/.lovable/", "/~"];

export const isPageMethodAllowed = (
  method: string,
  pathname: string,
  handlerType: "serverFn" | "router",
): boolean => {
  const upper = method.toUpperCase();
  if (upper === "GET" || upper === "HEAD") return true;
  if (handlerType === "serverFn") return true;
  if (pathname === "/api") return true;
  return EXEMPT_PREFIXES.some((prefix) => pathname.startsWith(prefix));
};

export const methodNotAllowedResponse = (): Response =>
  new Response("Method Not Allowed", {
    status: 405,
    headers: {
      Allow: PAGE_ALLOW_HEADER,
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
    },
  });
