import "./lib/zod-jitless";
import {
  createStart,
  createCsrfMiddleware,
  createMiddleware,
} from "@tanstack/react-start";

// Arms the process-level client-abort guard in the dev/SSR process too — in dev
// the Vite Node server, not src/server.ts, owns the HTTP socket that emits
// `Error: aborted` from abortIncoming when a client navigates away.
import "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { isClientAbort } from "./lib/is-client-abort";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";
import {
  applySecurityHeadersForRequest,
  createCspNonce,
} from "./lib/security-headers";
import {
  isPageMethodAllowed,
  methodNotAllowedResponse,
} from "./lib/page-methods";

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    if (isClientAbort(error)) return new Response(null, { status: 499 });
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Lovable hosting reads no header file from this repository, so security
// headers are attached here to every server response (pages, server routes,
// server functions).
// src/server.ts applies the same headers again to every outgoing response,
// including thrown errors and its own fallback 500/499 responses.
// A fresh nonce per request reaches the router through the global start
// context (getRouter reads it as ssr.nonce) and the CSP header of HTML pages.
const securityHeadersMiddleware = createMiddleware().server(
  async ({ next, request }) => {
    const cspNonce = createCspNonce();
    const result = await next({ context: { cspNonce } });
    return {
      ...result,
      response: applySecurityHeadersForRequest(
        result.response,
        request,
        cspNonce,
      ),
    };
  },
);

// Page routes used to render for any method (PUT / returned the home page).
// Only GET and HEAD reach the router now; /api routes and server functions
// are untouched.
const pageMethodMiddleware = createMiddleware().server(
  async ({ next, request, handlerType }) => {
    const { pathname } = new URL(request.url);
    if (!isPageMethodAllowed(request.method, pathname, handlerType)) {
      return methodNotAllowedResponse();
    }
    return next();
  },
);

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly to keep server functions protected
// from cross-site requests.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth],
  requestMiddleware: [
    securityHeadersMiddleware,
    pageMethodMiddleware,
    errorMiddleware,
    csrfMiddleware,
  ],
}));
