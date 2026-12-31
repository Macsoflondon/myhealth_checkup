// IndexNow submission endpoint.
// Push URL changes (new tests, price updates, new providers, etc.) to
// Bing / Yandex / Seznam / Naver via the IndexNow protocol.
//
// Auth model (verify_jwt = false, checked here before anything else):
//   - admin: a signed-in admin with two-step sign-in whose account is not
//     suspended, or
//   - server-to-server: the service-role key in the Authorization header.
//
// Body: { urls?: string[] }. With urls, those are submitted. With no urls
// (or an empty array) every apex <loc> in the live sitemap is submitted.
// Large lists are sent in batches, never truncated. Each send leaves one row
// in admin_activity_log (action indexnow_submitted).
//
// Docs: https://www.indexnow.org/documentation

import { withAdminCors } from "../_shared/admin-cors.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.51.0";
import { signedInAdmin } from "../_shared/admin-access.ts";
import {
  authAdminProbe,
  isServiceRoleCaller,
} from "../_shared/service-role-auth.ts";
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

/** The refusal, or who called: an admin's id, or null for our own server. */
async function authorise(
  authHeader: string,
): Promise<Response | { adminId: string | null }> {
  if (
    await isServiceRoleCaller(
      authHeader,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      authAdminProbe(Deno.env.get("SUPABASE_URL")!),
    )
  )
    return { adminId: null };
  const caller = await signedInAdmin(authHeader);
  return "error" in caller
    ? json({ error: caller.error }, caller.status)
    : { adminId: caller.userId };
}

/**
 * One change log row for each send, taken or refused. Crux Control shows the
 * newest as "Last sent": sending often can get the site refused for a day.
 */
async function recordSend(
  adminId: string | null,
  sent: { source: string; submitted: number; total: number; status: number },
): Promise<boolean> {
  try {
    const db = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } },
    );
    const complete = sent.submitted === sent.total;
    const { error } = await db.from("admin_activity_log").insert({
      admin_user_id: adminId,
      action: "indexnow_submitted",
      resource_type: "search_engines",
      resource_name: "IndexNow",
      new_value: sent,
      success: complete,
      error_message: complete
        ? null
        : `IndexNow took ${sent.submitted} of ${sent.total} addresses (HTTP ${sent.status}).`,
    });
    if (error) console.error("indexnow-submit: not recorded", error.code);
    return !error;
  } catch {
    console.error("indexnow-submit: not recorded");
    return false;
  }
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
        const caller = await authorise(req.headers.get("Authorization") ?? "");
        if (caller instanceof Response) return caller;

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
        const submitted = accepted.reduce((n, b) => n + b.submitted, 0);
        const recorded = await recordSend(caller.adminId, {
          source,
          submitted,
          total: urlList.length,
          status: (firstFailure ?? first)?.status ?? 0,
        });
        return json(
          {
            source,
            submitted,
            total: urlList.length,
            // Kept for existing callers: the first batch's IndexNow answer.
            status: first?.status ?? 0,
            indexNowResponse: first?.response ?? null,
            batches,
            // False: it was sent, but the change log does not have it.
            recorded,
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
