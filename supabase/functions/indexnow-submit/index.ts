// IndexNow submission endpoint.
// Push URL changes (new tests, price updates, new providers, etc.) to
// Bing / Yandex / Seznam / Naver via the IndexNow protocol.
//
// Auth model (verify_jwt = false, checked here before anything else):
//   - admin: a signed-in user whose has_role(admin) check passes (the role
//     check itself requires a completed two-step sign-in), or
//   - server-to-server: the service-role key in the Authorization header.
//
// Body: { urls?: string[] }. With urls, those are submitted. With no urls
// (or an empty array) every apex <loc> in the live sitemap is submitted.
// Large lists are sent in batches, never truncated.
//
// Docs: https://www.indexnow.org/documentation

import { withAdminCors } from "../_shared/admin-cors.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import {
  cleanUrls,
  extractSitemapUrls,
  HOST,
  MAX_URLS_PER_REQUEST,
  toBatches,
} from "./urls.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";

const KEY = "7401dcec289a56ae576163fbf0313388";
const KEY_LOCATION = `https://${HOST}/${KEY}.txt`;
const SITEMAP_URL = `https://${HOST}/sitemap.xml`;
const ENDPOINT = "https://api.indexnow.org/IndexNow";
const MAX_BODY_BYTES = 2_000_000;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < ea.length; i++) diff |= ea[i]! ^ (eb[i % eb.length] ?? 0);
  return diff === 0;
}

/** Returns null when the caller is authorised, otherwise the refusal. */
async function authorise(req: Request): Promise<Response | null> {
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader) return json({ error: "Unauthorized" }, 401);

  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (
    serviceKey.length > 0 &&
    timingSafeEqual(authHeader, `Bearer ${serviceKey}`)
  ) {
    return null;
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const {
    data: { user },
    error: userErr,
  } = await supabase.auth.getUser();
  if (userErr || !user) return json({ error: "Unauthorized" }, 401);

  const { data: isAdmin } = await supabase.rpc("has_role", {
    _user_id: user.id,
    _role: "admin",
  });
  if (isAdmin !== true) return json({ error: "Admin only" }, 403);
  return null;
}

async function fetchSitemapUrls(): Promise<string[]> {
  const res = await fetch(SITEMAP_URL, {
    headers: { Accept: "application/xml,text/xml" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Sitemap answered ${res.status}`);
  return extractSitemapUrls(await res.text());
}

Deno.serve(
  withAdminCors(
    withInvocationLog(
      "indexnow-submit",
      async (req) => {
        if (req.method !== "POST")
          return json({ error: "Method not allowed" }, 405);

        // 1. Auth, before the body is read or validated.
        const refusal = await authorise(req);
        if (refusal) return refusal;

        // 2. Body. An empty body means "submit the sitemap".
        const raw = await req.text();
        if (raw.length > MAX_BODY_BYTES) {
          return json({ error: "Request body too large" }, 413);
        }
        let supplied: unknown[] = [];
        if (raw.trim().length > 0) {
          let parsed: unknown;
          try {
            parsed = JSON.parse(raw);
          } catch {
            return json({ error: "Invalid JSON" }, 400);
          }
          const urls =
            parsed && typeof parsed === "object"
              ? (parsed as Record<string, unknown>)["urls"]
              : undefined;
          if (urls !== undefined && urls !== null && !Array.isArray(urls)) {
            return json({ error: "urls must be an array" }, 400);
          }
          supplied = Array.isArray(urls) ? urls : [];
        }

        // 3. Work out what to submit.
        let urlList: string[];
        let source: "request" | "sitemap";
        if (supplied.length > 0) {
          source = "request";
          urlList = cleanUrls(supplied);
          if (urlList.length === 0) {
            return json(
              { error: `No valid URLs. Must be https://${HOST}/...` },
              400,
            );
          }
        } else {
          source = "sitemap";
          try {
            urlList = await fetchSitemapUrls();
          } catch (err) {
            console.error(
              "indexnow-submit: sitemap fetch failed",
              err instanceof Error ? err.message : "unknown error",
            );
            return json({ error: "Could not read the sitemap" }, 502);
          }
          if (urlList.length === 0) {
            return json(
              { error: "The sitemap lists no URLs on this host" },
              502,
            );
          }
        }

        // 4. Submit in batches.
        // 200 = OK, 202 = accepted (async), 422 = invalid URLs, 429 = rate limit
        const batches: {
          submitted: number;
          status: number;
          response: string | null;
        }[] = [];
        for (const batch of toBatches(urlList, MAX_URLS_PER_REQUEST)) {
          try {
            const res = await fetch(ENDPOINT, {
              method: "POST",
              headers: { "Content-Type": "application/json; charset=utf-8" },
              body: JSON.stringify({
                host: HOST,
                key: KEY,
                keyLocation: KEY_LOCATION,
                urlList: batch,
              }),
              signal: AbortSignal.timeout(20_000),
            });
            const text = await res.text();
            batches.push({
              submitted: batch.length,
              status: res.status,
              response: text ? text.slice(0, 500) : null,
            });
          } catch {
            batches.push({
              submitted: batch.length,
              status: 0,
              response: null,
            });
          }
        }

        const accepted = batches.filter(
          (b) => b.status >= 200 && b.status < 300,
        );
        const firstFailure = batches.find(
          (b) => b.status < 200 || b.status >= 300,
        );
        const first = batches[0];
        return json(
          {
            source,
            submitted: accepted.reduce((n, b) => n + b.submitted, 0),
            total: urlList.length,
            // Kept for existing callers: the first batch's IndexNow answer.
            status: first?.status ?? 0,
            indexNowResponse: first?.response ?? null,
            batches,
          },
          firstFailure
            ? firstFailure.status >= 400 && firstFailure.status < 600
              ? firstFailure.status
              : 502
            : 200,
        );
      },
      "admins",
    ),
  ),
);
