/**
 * Edge cache for whole public HTML pages, used by src/server.ts.
 *
 * Hosting does not cache what the server returns, so the server stores a
 * finished page in the data centre's Cache API itself and answers the next
 * signed-out visitor from that copy without rendering or reading the
 * catalogue. A page is fresh for five minutes; after that it is still served
 * at once while a new copy is rendered in the background.
 *
 * A stored page cannot carry a per-request nonce, because every visitor would
 * receive the same one. Its nonce attributes are removed and its policy lists
 * the SHA-256 hash of each inline script that carried that response's nonce.
 *
 * Never stored or served: a request with an Authorization header or a
 * session cookie, admin and account surfaces, /api and server functions.
 */
import {
  buildSecurityHeaders,
  isEditorPreviewHost,
  isTrackingFreePath,
  resolvePolicyHost,
} from "../security-headers";

/** A stored page is served as is for five minutes. */
export const HTML_FRESH_SECONDS = 300;
/** After that it is served while a fresh copy renders, for up to six hours. */
export const HTML_STALE_SECONDS = 6 * 60 * 60;
/** Larger pages are rendered every time. */
const HTML_MAX_CHARS = 4_000_000;

const RENDERED_AT = "x-mhc-rendered-at";
/** Set by the router when a catalogue read failed during the render. */
const DEGRADED_HEADER = "x-mhc-degraded";
export const CACHE_STATUS_HEADER = "x-mhc-cache";
const KEY_ORIGIN = "https://public-html.invalid/";
const PRIVATE_HTML = "private, no-cache, max-age=0";

export type HtmlCacheStatus = "HIT" | "STALE" | "MISS" | "BYPASS";

/** The part of the Workers Cache API this module uses. */
export interface HtmlCacheStore {
  match(url: string): Promise<Response | undefined>;
  put(url: string, response: Response): Promise<void>;
}

const SESSION_COOKIE = /^sb-|auth|session|token|jwt/i;

/** True when the request could belong to a signed-in visitor. */
export const hasCredentials = (headers: Headers): boolean => {
  if (headers.has("authorization")) return true;
  const cookie = headers.get("cookie");
  if (!cookie) return false;
  return cookie
    .split(";")
    .some((part) => SESSION_COOKIE.test((part.split("=")[0] ?? "").trim()));
};

const NEVER_CACHED =
  /^\/(api|_serverFn|_server|__[^/]*|\.[^/]*|mcp|auth|reset-password|notification-history)(\/|$)/i;

/** Public pages only: no admin, account, API, sign-in or file paths. */
export const isCacheablePublicPath = (pathname: string): boolean =>
  !isTrackingFreePath(pathname) &&
  !NEVER_CACHED.test(pathname) &&
  !/\.[a-z0-9]+$/i.test(pathname);

/** Campaign parameters do not change the page, so they share one copy. */
const IGNORED_PARAMS = /^(utm_[a-z]+|gclid|fbclid|msclkid|gbraid|wbraid)$/i;

/**
 * The parameters that choose a page the site itself links to. A page with any
 * other parameter, such as the words of a health search, is rendered each time.
 */
const PAGE_PARAMS = /^(subcategory|category|panel|type)$/;

/** The cache key for a request, or null when it must be rendered. */
export const htmlCacheKey = (
  request: Request,
  buildId: string,
  allowPreviewHosts = false,
): string | null => {
  if (request.method !== "GET") return null;
  if (hasCredentials(request.headers)) return null;
  if (request.headers.has("range")) return null;
  const url = new URL(request.url);
  if (!isCacheablePublicPath(url.pathname)) return null;
  const host = resolvePolicyHost(
    url.host,
    request.headers.get("x-forwarded-host"),
  );
  if (!allowPreviewHosts && isEditorPreviewHost(host)) return null;
  const params = [...url.searchParams].filter(
    ([name]) => !IGNORED_PARAMS.test(name),
  );
  // What a visitor searched for, or picked, is not kept.
  if (params.some(([name]) => !PAGE_PARAMS.test(name))) return null;
  const search = new URLSearchParams(params).toString();
  if (search.length > 200) return null;
  return `${KEY_ORIGIN}${encodeURIComponent(buildId)}/${host}${url.pathname}${
    search ? `?${search}` : ""
  }`;
};

// A browser ends a script at "</script" followed by white space, "/" or ">",
// and ignores whatever else the end tag holds ("</script\t\n bar>"). The
// pattern ends it at the same place, so the text hashed here is the text a
// browser would run. It used to accept only white space before the ">".
const SCRIPT_RE =
  /<script\b([^>]*)>([\s\S]*?)<\/script(?:[\t\n\f\r /][^>]*)?>/gi;
const DATA_TYPE_RE =
  /\btype\s*=\s*["']?application\/(?:ld\+)?json["']?(?:\s|$)/i;
const NONCE_ATTRIBUTE_RE =
  /(?:^|\s)nonce\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;

const carriesNonce = (attrs: string, nonce: string): boolean => {
  for (const match of attrs.matchAll(NONCE_ATTRIBUTE_RE)) {
    if ((match[1] ?? match[2] ?? match[3]) === nonce) return true;
  }
  return false;
};

/**
 * The inline scripts a browser would run, with the text it hashes. When a
 * nonce is supplied, only scripts carrying that exact response nonce count.
 */
export const executableInlineScripts = (
  html: string,
  nonce?: string,
): string[] => {
  const out: string[] = [];
  for (const match of html.matchAll(SCRIPT_RE)) {
    const attrs = match[1] ?? "";
    const body = match[2] ?? "";
    if (/\bsrc\s*=/i.test(attrs) || DATA_TYPE_RE.test(attrs) || !body) continue;
    if (nonce !== undefined && !carriesNonce(attrs, nonce)) continue;
    // A browser hashes the text its HTML parser produced, not the raw bytes:
    // CRLF and CR become LF, and a NUL character becomes U+FFFD.
    out.push(body.replace(/\r\n?/g, "\n").replace(/\0/g, "\uFFFD"));
  }
  return out;
};

const sha256Base64 = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  let bin = "";
  for (const b of new Uint8Array(digest)) bin += String.fromCharCode(b);
  return btoa(bin);
};

/** CSP hash sources (without quotes), optionally limited to a response nonce. */
const inlineScriptHashes = async (
  html: string,
  nonce?: string,
): Promise<string[]> => {
  const hashes = await Promise.all(
    executableInlineScripts(html, nonce).map(
      async (body) => `sha256-${await sha256Base64(body)}`,
    ),
  );
  return [...new Set(hashes)];
};

const nonceOf = (response: Response): string | null =>
  /'nonce-([A-Za-z0-9+/]{22}==)'/.exec(
    response.headers.get("content-security-policy") ?? "",
  )?.[1] ?? null;

/** Only a complete, anonymous, successful HTML page may be stored. */
const isStorableResponse = (response: Response): boolean =>
  response.status === 200 &&
  response.body != null &&
  (response.headers.get("content-type") ?? "").includes("text/html") &&
  !response.headers.has("set-cookie") &&
  !response.headers.has(DEGRADED_HEADER) &&
  !/no-store/i.test(response.headers.get("cache-control") ?? "") &&
  nonceOf(response) !== null;

const DROPPED_FROM_COPY = [
  "set-cookie",
  "content-length",
  "content-encoding",
  "cache-control",
  "vary",
  // Any of these can overrule the cache-control the copy is stored with.
  "expires",
  "pragma",
  "cdn-cache-control",
  "cloudflare-cdn-cache-control",
  "surrogate-control",
  "server-timing",
  "content-security-policy",
  CACHE_STATUS_HEADER,
];

/**
 * Turns a rendered page into the copy that is stored: nonce attributes
 * removed and the policy rebuilt around the hashes of its inline scripts.
 */
const buildCacheEntry = async (
  html: string,
  rendered: Response,
  request: Request,
  now: number,
): Promise<Response | null> => {
  const nonce = nonceOf(rendered);
  if (!nonce || html.length > HTML_MAX_CHARS || !html.includes("</html>"))
    return null;
  // Select authorised scripts before removing their nonce attributes. A
  // script injected without this response's nonce must never receive a hash.
  const scriptHashes = await inlineScriptHashes(html, nonce);
  const body = html.split(` nonce="${nonce}"`).join("");
  const url = new URL(request.url);
  const host = resolvePolicyHost(
    url.host,
    request.headers.get("x-forwarded-host"),
  );
  const headers = new Headers(rendered.headers);
  for (const name of DROPPED_FROM_COPY) headers.delete(name);
  const security = buildSecurityHeaders(
    host,
    url.pathname,
    undefined,
    scriptHashes,
  );
  for (const [name, value] of Object.entries(security))
    headers.set(name, value);
  // Read only by the Cache API; visitors always get PRIVATE_HTML.
  headers.set("cache-control", `public, max-age=${HTML_STALE_SECONDS}`);
  headers.set(RENDERED_AT, String(now));
  return new Response(body, { status: 200, headers });
};

const fromEntry = (entry: Response, status: "HIT" | "STALE"): Response => {
  const headers = new Headers(entry.headers);
  headers.delete(RENDERED_AT);
  headers.delete("age");
  headers.delete("cf-cache-status");
  headers.set("cache-control", PRIVATE_HTML);
  headers.set("vary", "Host, X-Forwarded-Host");
  headers.set(CACHE_STATUS_HEADER, status);
  return new Response(entry.body, { status: 200, headers });
};

/**
 * What became of the last page this instance rendered for the cache.
 * "skipped": the answer may not be stored (not a 200 page, a failed catalogue
 * read, a cookie). "unusable": the page was cut short, too large or carried no
 * nonce. "refused": the cache threw.
 */
export type HtmlStoreOutcome = "stored" | "skipped" | "unusable" | "refused";

type KeepAlive = (work: Promise<unknown>) => void;

/**
 * The host's own way to keep work alive after the response, or null when it
 * gives none. Nitro calls the server entry with the request only, so `ctx` is
 * undefined on the live host and the platform's waitUntil sits on the request
 * object. Reading `ctx` alone found nothing, and the unfinished store was
 * dropped once the page had been sent.
 */
export const platformWaitUntil = (
  request: Request,
  ctx: unknown,
): KeepAlive | null => {
  const host = request as unknown as {
    waitUntil?: unknown;
    runtime?: { cloudflare?: { context?: unknown } };
  };
  for (const owner of [ctx, host, host.runtime?.cloudflare?.context]) {
    const keep = (owner as { waitUntil?: unknown } | null | undefined)
      ?.waitUntil;
    if (typeof keep === "function")
      return (work) => void keep.call(owner, work);
  }
  return null;
};

/** The longest a response's end waits for its copy to be stored. */
const HOLD_END_MS = 1_000;

/**
 * Passes every byte on at once, and ends the stream only when `work` has
 * settled. A host with no waitUntil still keeps a request alive while its
 * response is open, so the store finishes and no byte of the page waits.
 */
const endAfter = (
  body: ReadableStream<Uint8Array>,
  work: Promise<unknown>,
): ReadableStream<Uint8Array> => {
  const reader = body.getReader();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await reader.read();
      if (!done) {
        controller.enqueue(value);
        return;
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        work.catch(() => undefined),
        new Promise((resolve) => {
          timer = setTimeout(resolve, HOLD_END_MS);
        }),
      ]);
      clearTimeout(timer);
      controller.close();
    },
    cancel: (reason) => reader.cancel(reason),
  });
};

export interface HtmlCacheDeps {
  store: HtmlCacheStore | null;
  buildId: string;
  now: () => number;
  /** Keeps work alive after the response has been sent; null when nothing can. */
  waitUntil: KeepAlive | null;
  /** Told the outcome of each attempt to store a page. */
  onStore?: (outcome: HtmlStoreOutcome) => void;
  /** Local development only: lets localhost use the cache for tests. */
  allowPreviewHosts?: boolean;
}

export interface HtmlCacheResult {
  response: Response;
  status: HtmlCacheStatus;
  /** Age of the stored copy that was served, in seconds. */
  ageSeconds?: number;
}

/**
 * Answers a request from the stored page when allowed, otherwise renders it.
 * `render` receives the request to render; a background refresh passes a
 * copy, because the visitor's own request has finished by then.
 */
export async function serveWithHtmlCache(
  request: Request,
  render: (request: Request) => Promise<Response>,
  deps: HtmlCacheDeps,
): Promise<HtmlCacheResult> {
  const key = deps.store
    ? htmlCacheKey(request, deps.buildId, deps.allowPreviewHosts)
    : null;
  const store = deps.store;
  if (!key || !store)
    return { response: await render(request), status: "BYPASS" };

  const save = async (rendered: Response, body: ReadableStream<Uint8Array>) => {
    try {
      const html = await new Response(body).text();
      const entry = await buildCacheEntry(html, rendered, request, deps.now());
      if (entry) await store.put(key, entry);
      deps.onStore?.(entry ? "stored" : "unusable");
    } catch {
      // A page that could not be stored is simply rendered again next time.
      deps.onStore?.("refused");
    }
  };

  let entry: Response | undefined;
  try {
    entry = await store.match(key);
  } catch {
    entry = undefined;
  }
  if (entry) {
    const renderedAt = Number(entry.headers.get(RENDERED_AT));
    const ageSeconds = (deps.now() - renderedAt) / 1000;
    if (Number.isFinite(ageSeconds) && ageSeconds >= 0) {
      if (ageSeconds < HTML_FRESH_SECONDS)
        return { response: fromEntry(entry, "HIT"), status: "HIT", ageSeconds };
      // With nothing to keep a refresh alive, an old copy would be served for
      // six hours and never replaced, so the page is rendered now instead.
      if (deps.waitUntil && ageSeconds < HTML_STALE_SECONDS) {
        deps.waitUntil(
          (async () => {
            try {
              const fresh = await render(
                new Request(request.url, { headers: request.headers }),
              );
              if (isStorableResponse(fresh) && fresh.body)
                await save(fresh, fresh.body);
              else await fresh.body?.cancel();
            } catch {
              // The stored copy stays until a later render succeeds.
            }
          })(),
        );
        return {
          response: fromEntry(entry, "STALE"),
          status: "STALE",
          ageSeconds,
        };
      }
    }
  }

  const rendered = await render(request);
  if (!isStorableResponse(rendered) || !rendered.body) {
    deps.onStore?.("skipped");
    return { response: rendered, status: "MISS" };
  }
  // The visitor's copy streams exactly as before, nonce included; the second
  // branch is stored once the page has finished rendering.
  const [toVisitor, toStore] = rendered.body.tee();
  const saved = save(rendered, toStore);
  if (deps.waitUntil) deps.waitUntil(saved);
  return {
    response: new Response(
      deps.waitUntil ? toVisitor : endAfter(toVisitor, saved),
      rendered,
    ),
    status: "MISS",
  };
}
