// Refreshes the "Most popular" labels from each provider's own best-seller
// list (sources and reading rules in ../_shared/scrape/popular-lists.ts).
//
// It writes is_popular and popularity_rank and nothing else. Prices, links,
// pictures and descriptions belong to the price sync. Until 28/12/2026 this
// job also copied them from listing pages, which put Lola's subscription
// price (£10 below the one-off price) on up to eight tests every morning and
// replaced stored kit pictures with links to provider sites.
//
// Each provider's page is read before anything is written. A page that cannot
// be read leaves that provider's labels as they are and the run answers 502,
// so it shows as failed. A provider without a list of its own holds no labels.
import { withAdminCors } from "../_shared/admin-cors.ts";
import {
  createClient,
  type SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2";
import { internalErrorResponse } from "../_shared/errors.ts";
import { recordedRun } from "../_shared/admin-activity.ts";
import { signedInAdmin } from "../_shared/admin-access.ts";
import {
  authAdminProbe,
  isServiceRoleCaller,
} from "../_shared/service-role-auth.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import {
  type CatalogueRow,
  planPopular,
  POPULAR_SOURCES,
  type PopularSource,
} from "../_shared/scrape/popular-lists.ts";
import { unreadReason } from "../_shared/scrape/run-outcome.ts";

const USER_AGENT =
  "myhealthcheckup-comparison-bot/1.0 (+https://myhealthcheckup.co.uk)";
const PAGE_TIMEOUT_MS = 75_000;

interface ProviderResult {
  provider: string;
  name: string;
  /** Tests labelled from this run. */
  matched: number;
  tests: string[];
  /** On the provider's list but not in the catalogue. */
  unmatched: string[];
  error?: string;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "Content-Type": "application/json" },
  });

async function readPage(
  source: PopularSource,
  firecrawlKey: string,
): Promise<string> {
  const signal = AbortSignal.timeout(PAGE_TIMEOUT_MS);
  if (source.via === "direct") {
    const res = await fetch(source.url, {
      headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
      signal,
    });
    if (!res.ok) {
      await res.body?.cancel();
      throw notOpened(source, res.status);
    }
    return await res.text();
  }
  const res = await fetch("https://api.firecrawl.dev/v2/scrape", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${firecrawlKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      url: source.url,
      formats: ["rawHtml"],
      onlyMainContent: false,
      // A copy up to a day old is still today's list and costs nothing extra.
      maxAge: 86_400_000,
      timeout: 60_000,
    }),
    signal,
  });
  if (!res.ok) {
    await res.body?.cancel();
    console.error(`[${source.providerId}] Firecrawl answered ${res.status}`);
    throw new StatedError(
      "Firecrawl, the service that opens the page, refused the request",
    );
  }
  const page = (await res.json()) as {
    data?: { rawHtml?: string; metadata?: { statusCode?: number } };
  };
  const status = page.data?.metadata?.statusCode;
  if (status !== undefined && status >= 400) throw notOpened(source, status);
  if (!page.data?.rawHtml) throw new StatedError("Firecrawl returned no page");
  return page.data.rawHtml;
}

/** A cause in our own words, safe to answer with. */
class StatedError extends Error {}

/** Why a provider's page was not opened. The code it answered is in the log. */
function notOpened(source: PopularSource, status: number): StatedError {
  console.error(`[${source.providerId}] HTTP ${status}: ${source.url}`);
  return new StatedError(unreadReason(status));
}

/** Our words for the answer. The database's code goes to the log. */
function notSaved(error: { code?: string }): StatedError {
  console.error("labels could not be saved", error.code);
  return new StatedError("its labels could not be saved");
}

async function clearLabels(
  supabase: SupabaseClient,
  provider: string,
  keepIds: string[],
) {
  let query = supabase
    .from("provider_tests")
    .update({ is_popular: false, popularity_rank: null })
    .eq("provider_id", provider)
    .eq("is_popular", true);
  if (keepIds.length > 0)
    query = query.not("id", "in", `(${keepIds.join(",")})`);
  const { error } = await query;
  if (error) throw notSaved(error);
}

async function refreshProvider(
  supabase: SupabaseClient,
  source: PopularSource,
  firecrawlKey: string,
): Promise<ProviderResult> {
  const provider = source.providerId;
  const result: ProviderResult = {
    provider,
    name: source.name,
    matched: 0,
    tests: [],
    unmatched: [],
  };
  try {
    const reading = source.read(await readPage(source, firecrawlKey));
    if (reading.state === "unreadable") throw new StatedError(reading.reason);
    if (reading.state === "none") {
      await clearLabels(supabase, provider, []);
      return result;
    }

    const { data, error } = await supabase
      .from("provider_tests")
      .select("id, test_name, url, is_popular, popularity_rank")
      .eq("provider_id", provider)
      .eq("is_active", true)
      .or("is_addon.is.null,is_addon.eq.false");
    if (error) {
      console.error("listed tests could not be read", error.code);
      throw new StatedError("its listed tests could not be read");
    }
    const rows = (data ?? []) as CatalogueRow[];
    const plan = planPopular(reading.handles, rows);
    if (plan.label.length === 0)
      throw new StatedError("no listed product is in the catalogue");

    for (const { id, rank } of plan.label) {
      const current = rows.find((row) => row.id === id);
      if (current?.is_popular === true && current.popularity_rank === rank)
        continue;
      const { error: labelError } = await supabase
        .from("provider_tests")
        .update({ is_popular: true, popularity_rank: rank })
        .eq("id", id);
      if (labelError) throw notSaved(labelError);
    }
    await clearLabels(
      supabase,
      provider,
      plan.label.map((row) => row.id),
    );
    result.matched = plan.label.length;
    result.tests = plan.label.map((row) => row.test_name);
    result.unmatched = plan.unmatched;
  } catch (error) {
    // Only our own sentences go into the answer. A failed fetch or a page that
    // is not JSON is thrown in the runtime's words, which can quote it.
    if (error instanceof StatedError) result.error = error.message;
    else {
      console.error(`[${provider}] stopped:`, error);
      result.error = "its page could not be read";
    }
  }
  console.log(`[${provider}]`, JSON.stringify(result));
  return result;
}

async function refresh(
  supabaseUrl: string,
  serviceKey: string,
): Promise<Response> {
  try {
    const firecrawlKey = Deno.env.get("FIRECRAWL_API_KEY");
    if (!firecrawlKey)
      return json(
        {
          success: false,
          error:
            "The key for Firecrawl, the service that opens the pages, is not set in the edge function secrets.",
        },
        500,
      );

    const supabase = createClient(supabaseUrl, serviceKey);

    // No list of its own, no label.
    const listed = POPULAR_SOURCES.map((source) => source.providerId);
    const { error: unlistedError } = await supabase
      .from("provider_tests")
      .update({ is_popular: false, popularity_rank: null })
      .eq("is_popular", true)
      .not("provider_id", "in", `(${listed.join(",")})`);
    if (unlistedError) throw notSaved(unlistedError);

    const providers = await Promise.all(
      POPULAR_SOURCES.map((source) =>
        refreshProvider(supabase, source, firecrawlKey),
      ),
    );
    const failed = providers.filter((result) => result.error);
    return json(
      {
        success: failed.length === 0,
        providers,
        ...(failed.length > 0 && {
          error: `Not refreshed: ${failed
            .map((result) => `${result.name} (${result.error})`)
            .join(", ")}.`,
        }),
      },
      failed.length === 0 ? 200 : 502,
    );
  } catch (err) {
    return internalErrorResponse(
      "scrape-popular-tests",
      err,
      {},
      {
        body: { success: false },
      },
    );
  }
}

Deno.serve(
  withAdminCors(
    withInvocationLog("scrape-popular-tests", async (req) => {
      const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
      const supabaseUrl = Deno.env.get("SUPABASE_URL")!;

      // Scheduled and server calls send the service key. Anyone else must be an
      // active admin with two-step sign-in.
      const authHeader = req.headers.get("Authorization") ?? "";
      let adminId: string | null = null;
      if (
        !(await isServiceRoleCaller(
          authHeader,
          serviceKey,
          authAdminProbe(supabaseUrl),
        ))
      ) {
        const caller = await signedInAdmin(authHeader);
        if ("error" in caller)
          return json({ error: caller.error }, caller.status);
        adminId = caller.userId;
      }

      return await recordedRun("popular_tests_refreshed", adminId, () =>
        refresh(supabaseUrl, serviceKey),
      );
    }),
  ),
);
