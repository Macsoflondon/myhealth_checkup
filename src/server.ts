import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { isClientAbort } from "./lib/is-client-abort";
import { applySecurityHeadersForRequest } from "./lib/security-headers";
import {
  CACHE_STATUS_HEADER,
  serveWithHtmlCache,
  type HtmlCacheStatus,
  type HtmlCacheStore,
  type HtmlStoreOutcome,
} from "./lib/server/public-html-cache";
import { catalogueReadStats } from "./services/public-catalogue-memo";
import {
  beginRequest,
  endRequest,
  markResponseStarted,
  recordAbort,
} from "./lib/abort-diagnostics";

type ServerEntry = {
  fetch: (
    request: Request,
    env: unknown,
    ctx: unknown,
  ) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;
/** How long this server instance took to load the app, once it has. */
let appLoadMs: number | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    const started = Date.now();
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => {
        appLoadMs = Date.now() - started;
        return (m.default ?? m) as ServerEntry;
      },
    );
  }
  return serverEntryPromise;
}

/** Set at build time (vite.config.ts) so a publish never serves old pages. */
declare const __MHC_BUILD_ID__: string | undefined;
const BUILD_ID =
  typeof __MHC_BUILD_ID__ === "string" ? __MHC_BUILD_ID__ : "dev";

const HTML_CACHE_NAME = "public-html-v1";

/** Local development has no Cache API; this stand-in exists only there. */
const devPages = new Map<
  string,
  { body: string; headers: [string, string][] }
>();
const devStore: HtmlCacheStore = {
  match: async (url) => {
    const page = devPages.get(url);
    return page
      ? new Response(page.body, { headers: page.headers })
      : undefined;
  },
  put: async (url, response) => {
    if (devPages.size >= 20) devPages.clear();
    devPages.set(url, {
      body: await response.text(),
      headers: [...response.headers],
    });
  },
};

// The opened cache itself, never the pending open (see public-catalogue-memo).
let htmlStore: HtmlCacheStore | null | undefined;
async function openHtmlStore(): Promise<HtmlCacheStore | null> {
  if (htmlStore !== undefined) return htmlStore;
  if (import.meta.env.DEV) {
    htmlStore = devStore;
    return htmlStore;
  }
  try {
    const storage = (globalThis as { caches?: CacheStorage }).caches;
    if (!storage || typeof storage.open !== "function") {
      htmlStore = null;
      return null;
    }
    const opened = (await storage.open(HTML_CACHE_NAME)) as HtmlCacheStore;
    htmlStore = opened;
    return opened;
  } catch {
    return null;
  }
}

/** What became of the last page this instance tried to store, if any. */
let lastStore: HtmlStoreOutcome | undefined;

/** Requests this server instance has answered; 1 means it has just started. */
let requestsServed = 0;

/**
 * Server-Timing shows where a response's time went, in DevTools or
 * `curl -D -`: whether the page came from the edge cache, whether this
 * instance had just started, how long loading the app and rendering took, and
 * how many catalogue reads reached the database. `store` says what became of the
 * last page this instance rendered and tried to keep: "none" after a request
 * that should have stored one means the work was dropped. Durations, counts and
 * fixed words only.
 */
function serverTiming(input: {
  status: HtmlCacheStatus;
  ageSeconds: number | undefined;
  instanceRequest: number;
  appLoadedNow: number | undefined;
  totalMs: number;
  reads: {
    memoHits: number;
    sharedHits: number;
    sourceReads: number;
    sourceMs: number;
  };
}): string {
  const parts = [
    `cache;desc="${input.status}${
      input.ageSeconds === undefined
        ? ""
        : ` age=${Math.round(input.ageSeconds)}s`
    }"`,
    `store;desc="${lastStore ?? "none"}"`,
    `instance;desc="${input.instanceRequest === 1 ? "new" : "warm"} request=${input.instanceRequest}"`,
    `server;dur=${input.totalMs}`,
  ];
  if (input.appLoadedNow !== undefined)
    parts.push(`app-load;dur=${input.appLoadedNow}`);
  const { memoHits, sharedHits, sourceReads, sourceMs } = input.reads;
  if (memoHits + sharedHits + sourceReads > 0)
    parts.push(
      `catalogue;dur=${sourceMs};desc="database=${sourceReads} edge=${sharedHits} memory=${memoHits}"`,
    );
  return parts.join(", ");
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(
  response: Response,
): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  const capturedError = consumeLastCapturedError();
  if (isClientAbort(capturedError)) {
    return new Response(null, { status: 499 });
  }
  console.error(capturedError ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as {
      unhandled?: unknown;
      message?: unknown;
    };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    const started = Date.now();
    const instanceRequest = ++requestsServed;
    const appLoadedBefore = appLoadMs !== undefined;
    const before = catalogueReadStats();
    const background = (ctx as { waitUntil?: (p: Promise<unknown>) => void })
      ?.waitUntil;
    const { response, status, ageSeconds } = await serveWithHtmlCache(
      request,
      (toRender) => handle(toRender, env, ctx),
      {
        store: await openHtmlStore(),
        buildId: BUILD_ID,
        now: Date.now,
        waitUntil: (work) => {
          if (typeof background === "function") background.call(ctx, work);
          else void work.catch(() => undefined);
        },
        onStore: (outcome) => {
          lastStore = outcome;
        },
        allowPreviewHosts: import.meta.env.DEV,
      },
    );
    const out = applySecurityHeadersForRequest(response, request);
    const after = catalogueReadStats();
    try {
      out.headers.set(CACHE_STATUS_HEADER, status);
      out.headers.set(
        "Server-Timing",
        serverTiming({
          status,
          ageSeconds,
          instanceRequest,
          appLoadedNow:
            !appLoadedBefore && appLoadMs !== undefined ? appLoadMs : undefined,
          totalMs: Date.now() - started,
          reads: {
            memoHits: after.memoHits - before.memoHits,
            sharedHits: after.sharedHits - before.sharedHits,
            sourceReads: after.sourceReads - before.sourceReads,
            sourceMs: after.sourceMs - before.sourceMs,
          },
        }),
      );
    } catch {
      // Diagnostics never fail a response.
    }
    return out;
  },
};

async function handle(
  request: Request,
  env: unknown,
  ctx: unknown,
): Promise<Response> {
  const requestId = beginRequest(request);
  try {
    const handler = await getServerEntry();
    const response = await handler.fetch(request, env, ctx);
    markResponseStarted(requestId);
    // The body may still be streaming; a cut mid-stream is a post-render abort.
    request.signal?.addEventListener("abort", () => {
      recordAbort(
        new Error("request signal aborted"),
        "post-render",
        requestId,
      );
    });
    return await normalizeCatastrophicSsrResponse(response);
  } catch (error) {
    // Client went away mid-request: no error page, but keep a structured trace.
    if (isClientAbort(error)) {
      recordAbort(error, "during-render", requestId);
      return new Response(null, { status: 499 });
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  } finally {
    endRequest(requestId);
  }
}
