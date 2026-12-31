// Refreshes each provider's Trustpilot score and number of reviews in
// public.provider_ratings, the one source of the ratings on the site.
//
// It uses Trustpilot's official API only, with the key in TRUSTPILOT_API_KEY.
// Until 29/12/2026 it read Trustpilot's web pages, which their robots.txt
// forbids, and got 403 on every run since 09/11/2026 while answering 200.
//
// Nothing is estimated: when a score cannot be read, the last one stays with
// its own checked_at, and the site stops showing it once it is too old
// (src/services/provider-ratings-service.ts).
//
// Without a key it asks nothing, marks the rows "no_key" and answers 200 with
// configured: false. With a key, any provider it could not read is an error
// answer that names it.
//
// Called daily by the cron job refresh-provider-ratings (Trustpilot asks for
// shown scores to be refreshed every 24 hours), or by an admin with two-step
// sign-in.
import { withAdminCors } from "../_shared/admin-cors.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.51.0";
import { verifyAdminCaller } from "../_shared/admin-access.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import {
  authAdminProbe,
  isServiceRoleCaller,
} from "../_shared/service-role-auth.ts";
import {
  businessUnitUrl,
  PROVIDER_DOMAINS,
  type Reading,
  readBusinessUnit,
} from "./trustpilot-api.ts";
const NO_KEY =
  "No Trustpilot API key is set, so ratings are not refreshed. Add TRUSTPILOT_API_KEY to the edge function secrets.";
const TIMEOUT_MS = 15_000;
const PAUSE_MS = 500;
const RETRY_WAIT_MS = 3_000;

type Outcome =
  | Reading
  | { state: "not_listed" }
  /** Asking about the next provider would fail the same way. */
  | { state: "stop"; reason: string };

const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status });
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function ask(domain: string, apiKey: string): Promise<Outcome> {
  const once = async (): Promise<Outcome & { retry?: boolean }> => {
    try {
      const response = await fetch(businessUnitUrl(domain), {
        headers: { apikey: apiKey, Accept: "application/json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) return readBusinessUnit(await response.json(), domain);
      await response.body?.cancel();
      if (response.status === 404) return { state: "not_listed" };
      if (response.status === 401 || response.status === 403)
        return {
          state: "stop",
          reason: `Trustpilot refused the API key (HTTP ${response.status})`,
        };
      if (response.status === 429)
        return {
          state: "stop",
          reason: "Trustpilot limited the number of requests (HTTP 429)",
        };
      return {
        state: "unreadable",
        reason: `Trustpilot answered HTTP ${response.status}`,
        retry: response.status >= 500,
      };
    } catch {
      return {
        state: "unreadable",
        reason: "Trustpilot did not answer",
        retry: true,
      };
    }
  };
  const first = await once();
  if (!first.retry) return first;
  await sleep(RETRY_WAIT_MS);
  return await once();
}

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
      const apiKey = Deno.env.get("TRUSTPILOT_API_KEY")?.trim();
      if (!apiKey) {
        const { error } = await db
          .from("provider_ratings")
          .update({
            last_status: "no_key",
            last_error: NO_KEY,
            updated_at: new Date().toISOString(),
          })
          .in("provider_id", Object.keys(PROVIDER_DOMAINS));
        if (error)
          return json(
            { error: "The ratings table could not be written." },
            500,
          );
        // An error status, not 200: the job did not do its work, and a 200
        // showed it as Working in Crux Control while no rating was refreshed.
        return json({ error: NO_KEY, configured: false, checked: 0 }, 503);
      }

      const rated: string[] = [];
      const unrated: string[] = [];
      const problems: string[] = [];
      for (const [providerId, domain] of Object.entries(PROVIDER_DOMAINS)) {
        const result = await ask(domain, apiKey);
        if (result.state === "stop") {
          problems.push(result.reason);
          break;
        }
        const now = new Date().toISOString();
        const attempt = {
          provider_id: providerId,
          source: "trustpilot",
          last_attempt_at: now,
          last_status: result.state === "rated" ? "ok" : result.state,
          last_error: result.state === "unreadable" ? result.reason : null,
          updated_at: now,
        };
        const { error } = await db.from("provider_ratings").upsert(
          result.state === "rated"
            ? {
                ...attempt,
                source_url: result.sourceUrl,
                rating: result.rating,
                review_count: result.count,
                checked_at: now,
              }
            : attempt,
        );
        if (error)
          problems.push(`${providerId}: the result could not be saved`);
        else if (result.state === "rated") rated.push(providerId);
        else if (result.state === "unreadable")
          problems.push(`${providerId}: ${result.reason}`);
        else unrated.push(providerId);
        await sleep(PAUSE_MS);
      }
      if (problems.length > 0)
        return json(
          {
            error: `Ratings were not fully refreshed. ${problems.join(". ")}.`,
            rated,
          },
          502,
        );
      return json({
        ok: true,
        configured: true,
        checked: rated.length,
        rated,
        unrated,
      });
    }),
  ),
);
