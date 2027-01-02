// Refreshes the provider-stated ratings in public.provider_ratings, the one
// source of the ratings on the site: the overall review score each provider
// prints on its own website, with the review platform it names there.
//
// It reads one page per provider (provider-pages.ts) and nothing else. It never
// asks trustpilot.com, feefo.com or google.com, so a score is the provider's own
// statement and is shown as that. The function keeps its old name because the
// cron job, the function logs and the health check call it by that name.
//
// A score is stored only with the provider's own listing on that platform, which
// the page must link to in the same block as the score. Without that link the
// stored score is cleared at once and the reason kept. That is a decision, not a
// failed check, so the run still succeeds and names the provider in "withheld".
//
// Every run reads each provider's page once, with no second try, and only when
// the site's robots.txt allows it.
//
// Nothing is estimated: when a score cannot be read, the last one stays with its
// own checked_at, the reason goes to last_status and last_error, and the site
// stops showing the score once it is too old
// (src/services/provider-ratings-service.ts). Any provider it could not read is
// an error answer that names it.
//
// It never writes hidden_at or hidden_reason: a score an admin removed after a
// report (admin_set_provider_score_hidden) stays off the site whatever it reads.
//
// Called every six hours by the cron job refresh-provider-ratings, after that
// cycle's price syncs and independent of them, or by an admin with two-step
// sign-in.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.51.0";
import { verifyAdminCaller } from "../_shared/admin-access.ts";
import { withAdminCors } from "../_shared/admin-cors.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import {
  authAdminProbe,
  isServiceRoleCaller,
} from "../_shared/service-role-auth.ts";
import {
  PROVIDER_PAGES,
  type Reading,
  readStatedRating,
} from "./provider-pages.ts";
import { robotsAllow } from "./robots.ts";

const AGENT = "YourHealthCheckupBot";
const USER_AGENT = `${AGENT}/1.0 (+https://myhealthcheckup.co.uk/how-we-rank)`;
const TIMEOUT_MS = 15_000;
const UNDEFINED_COLUMN = "42703";

type Outcome =
  | Reading
  | {
      ok: false;
      status: "robots_refused" | "page_unavailable";
      reason: string;
    };

/** The row after a check. A failed one keeps the last score and its date. */
function afterCheck(
  page: (typeof PROVIDER_PAGES)[string],
  result: Outcome,
  now: string,
): Record<string, unknown> {
  if (result.ok)
    return {
      is_provider_stated: true,
      source: page.platform,
      source_url: page.url,
      listing_url: result.listing,
      rating: result.rating,
      // Null when not stated, so an older number never stays behind.
      review_count: result.count,
      checked_at: now,
      last_status: "ok",
      last_error: null,
      updated_at: now,
    };
  const failed = {
    last_status: result.status,
    last_error: result.reason,
    updated_at: now,
  };
  return result.status === "no_listing_link"
    ? {
        ...failed,
        is_provider_stated: false,
        source: null,
        source_url: null,
        listing_url: null,
        rating: null,
        review_count: null,
        checked_at: null,
      }
    : failed;
}

const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status });

/** One request, no redirect: another address is another page. Null: no answer. */
async function read(
  url: string,
): Promise<{ status: number; text: string } | null> {
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "text/html, text/plain" },
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok)
      return { status: response.status, text: await response.text() };
    await response.body?.cancel();
    return { status: response.status, text: "" };
  } catch {
    return null;
  }
}

async function readProvider(
  page: (typeof PROVIDER_PAGES)[string],
): Promise<Outcome> {
  const { origin, pathname } = new URL(page.url);
  const robots = await read(`${origin}/robots.txt`);
  // No robots.txt (404 or 410) means no rules. Anything else unread means the
  // rules are unknown, so the page is left alone.
  const noRules = robots?.status === 404 || robots?.status === 410;
  if (!robots || (robots.status !== 200 && !noRules))
    return {
      ok: false,
      status: "page_unavailable",
      reason: `its robots.txt could not be read${robots ? ` (HTTP ${robots.status})` : ""}`,
    };
  if (!robotsAllow(robots.text, AGENT, pathname))
    return {
      ok: false,
      status: "robots_refused",
      reason: "its robots.txt does not allow the page to be read",
    };
  const answer = await read(page.url);
  if (!answer || answer.status !== 200)
    return {
      ok: false,
      status: "page_unavailable",
      reason: answer
        ? `its page answered HTTP ${answer.status}`
        : "its page did not answer",
    };
  return readStatedRating(answer.text, page);
}

// The scheduler and an admin's browser are the only callers, so the answer
// names the site's own origin and no other (admin-cors.ts).
Deno.serve(
  withAdminCors(
    withInvocationLog("refresh-trustpilot-ratings", async (req) => {
      const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
      const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
      const authHeader = req.headers.get("Authorization") ?? "";
      if (
        !(await isServiceRoleCaller(
          authHeader,
          serviceKey,
          authAdminProbe(supabaseUrl),
        ))
      ) {
        const refusal = await verifyAdminCaller(authHeader);
        if (refusal) return json({ error: refusal.error }, refusal.status);
      }

      const db = createClient(supabaseUrl, serviceKey, {
        auth: { persistSession: false },
      });
      // Read first, so a database without the new columns costs no provider a visit
      // and never stores a score without its listing.
      const before = await db
        .from("provider_ratings")
        .select("provider_id, listing_url")
        .in("provider_id", Object.keys(PROVIDER_PAGES));
      if (before.error)
        return before.error.code === UNDEFINED_COLUMN
          ? json(
              {
                error:
                  "Ratings are not refreshed yet: the database change for review listings has not been applied.",
              },
              503,
            )
          : json({ error: "The ratings table could not be read." }, 500);

      const rated: string[] = [];
      const withheld: Record<string, string> = {};
      const problems: string[] = [];
      for (const [providerId, page] of Object.entries(PROVIDER_PAGES)) {
        // Recorded before the visit, so a run that is cut off leaves a trace.
        const started = new Date().toISOString();
        const attempt = await db
          .from("provider_ratings")
          .update({
            last_attempt_at: started,
            last_status: "started",
            last_error: "The check started and did not finish.",
            updated_at: started,
          })
          .eq("provider_id", providerId)
          .select("provider_id");
        if (attempt.error) {
          problems.push(`${providerId}: the check could not be recorded`);
          continue;
        }
        if (attempt.data.length === 0) {
          problems.push(`${providerId}: it has no row in the ratings table`);
          continue;
        }

        const result = await readProvider(page);
        const { error } = await db
          .from("provider_ratings")
          .update(afterCheck(page, result, new Date().toISOString()))
          .eq("provider_id", providerId);
        if (error)
          problems.push(`${providerId}: the result could not be saved`);
        else if (result.ok) rated.push(providerId);
        else if (result.status === "no_listing_link")
          withheld[providerId] = result.reason;
        else problems.push(`${providerId}: ${result.reason}`);
      }
      if (problems.length > 0)
        return json(
          {
            error: `Ratings were not fully refreshed. ${problems.join(". ")}.`,
            rated,
            withheld,
          },
          502,
        );
      return json({ ok: true, rated, withheld });
    }),
  ),
);
