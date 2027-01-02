/**
 * apify-scrape-provider — dispatch a provider catalogue crawl to Apify.
 *
 * Large catalogues (Medichecks, Medical Diagnosis, Clinilabs) cannot be
 * scraped inside a 150 s edge function. This function loads the provider's
 * crawl config, starts an `apify/cheerio-scraper` run, registers a webhook
 * for that run pointing at `apify-ingest`, and returns immediately with the run id.
 * It deliberately does NOT poll — waiting would reintroduce the timeout.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.51.0";
import { internalErrorResponse } from "../_shared/errors.ts";
import {
  apifyRunWebhook,
  readApifyIngestSecret,
} from "../_shared/apify-ingest-secret.ts";
import { legacyGate } from "../_shared/legacy-gate.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const ACTOR_ID = "apify~cheerio-scraper";
const PROVIDER_ID_RE = /^[a-z0-9][a-z0-9-]{1,63}$/;
const APIFY_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_PAGES = 300;
const DEFAULT_MAX_CONCURRENCY = 4;

interface ApifyProviderConfig {
  provider_id: string;
  start_urls: { url: string }[];
  page_function: string;
  link_selector: string | null;
  globs: string[];
  max_pages_per_crawl: number | null;
  max_concurrency: number | null;
  enabled: boolean;
}

function isAuthorised(req: Request): boolean {
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const cronSecret = Deno.env.get("SCRAPER_CRON_SECRET") ?? "";
  const auth = req.headers.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ")
    ? auth.slice(7).trim()
    : "";
  if (serviceKey && bearer === serviceKey) return true;
  const cronHeader = req.headers.get("x-cron-secret") ?? "";
  return Boolean(cronSecret) && cronHeader === cronSecret;
}

Deno.serve(async (req) => {
  const switchedOff = legacyGate();
  if (switchedOff) return switchedOff;

  if (req.method === "OPTIONS")
    return new Response(null, { headers: corsHeaders });

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  if (!isAuthorised(req)) return json({ error: "Unauthorized" }, 401);

  const apifyToken = Deno.env.get("APIFY_API_TOKEN");
  if (!apifyToken) {
    // Fail loudly — a silent no-op would look like a healthy scrape.
    return json({ error: "APIFY_API_TOKEN is not configured" }, 500);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(supabaseUrl, serviceKey);

  // Dedicated webhook secret from Vault; never the service role key. Without
  // it no run starts, so Apify is never handed a fallback credential.
  const ingestSecret = await readApifyIngestSecret(supabase);
  if (ingestSecret === null) {
    console.error(
      "[apify-scrape-provider] apify_ingest_secret is empty or unreadable",
    );
    return json({ error: "Webhook secret not configured" }, 503);
  }

  try {
    const body = await req.json().catch(() => ({}));
    const providerId: string = String(
      body.provider_id ?? body.providerId ?? "",
    );
    if (!PROVIDER_ID_RE.test(providerId))
      return json({ error: "Invalid or missing provider_id" }, 400);

    const { data: config, error: configError } = await supabase
      .from("apify_provider_configs")
      .select("*")
      .eq("provider_id", providerId)
      .maybeSingle<ApifyProviderConfig>();

    if (configError) {
      console.error("[apify-scrape-provider] config:", configError.message);
      return json({ error: "The Apify settings could not be read." }, 500);
    }
    if (!config)
      return json({ error: `No Apify config for provider ${providerId}` }, 404);
    if (!config.enabled)
      return json({ error: `Apify config for ${providerId} is disabled` }, 409);

    const startUrls = Array.isArray(config.start_urls) ? config.start_urls : [];
    if (startUrls.length === 0)
      return json({ error: `No start_urls configured for ${providerId}` }, 400);

    // Record the run up-front so an abandoned crawl is visible, not invisible.
    const { data: runRow, error: runError } = await supabase
      .from("scrape_runs")
      .insert({
        provider_id: providerId,
        scraper_function: "apify-scrape-provider",
        status: "running",
        metadata: { actor: ACTOR_ID, dispatched_at: new Date().toISOString() },
      })
      .select("id")
      .single();
    if (runError) {
      console.error("[apify-scrape-provider] run log:", runError.message);
      return json(
        { error: "The run could not be opened in the run log." },
        500,
      );
    }
    const scrapeRunId: string = runRow.id;

    const input = {
      startUrls,
      globs: (Array.isArray(config.globs) ? config.globs : []).map(
        (glob: string) => ({ glob }),
      ),
      linkSelector: config.link_selector ?? "a[href]",
      pageFunction: config.page_function,
      // Cost control: never unlimited, modest concurrency, Apify proxy, robots respected.
      maxPagesPerCrawl:
        config.max_pages_per_crawl && config.max_pages_per_crawl > 0
          ? config.max_pages_per_crawl
          : DEFAULT_MAX_PAGES,
      maxConcurrency:
        config.max_concurrency && config.max_concurrency > 0
          ? config.max_concurrency
          : DEFAULT_MAX_CONCURRENCY,
      respectRobotsTxtFile: true,
      proxyConfiguration: { useApifyProxy: true },
      maxRequestRetries: 2,
      ignoreSslErrors: false,
    };

    const failRun = async (message: string) => {
      console.error(`[apify-scrape-provider] ${message}`);
      await supabase
        .from("scrape_runs")
        .update({
          status: "error",
          finished_at: new Date().toISOString(),
          errors: [{ message }],
        })
        .eq("id", scrapeRunId);
      await supabase.from("scraper_alerts").insert({
        provider_id: providerId,
        alert_type: "scrape_failed",
        severity: "critical",
        message: message.slice(0, 1000),
      });
      return json({ success: false, error: message }, 502);
    };
    const callApify = (path: string, body: unknown) =>
      fetch(`https://api.apify.com/v2/${path}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apifyToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(APIFY_TIMEOUT_MS),
      });

    const startRes = await callApify(`acts/${ACTOR_ID}/runs`, input);

    if (!startRes.ok) {
      console.error(
        "[apify-scrape-provider] run start:",
        (await startRes.text()).slice(0, 500),
      );
      return await failRun(`Apify run start failed [${startRes.status}]`);
    }

    const started = await startRes.json();
    const apifyRunId: string = started?.data?.id ?? "";
    const datasetId: string = started?.data?.defaultDatasetId ?? "";
    if (!apifyRunId || !datasetId)
      return await failRun("Apify started a run without naming it");

    await supabase
      .from("scrape_runs")
      .update({
        metadata: {
          actor: ACTOR_ID,
          apify_run_id: apifyRunId,
          apify_dataset_id: datasetId,
          dispatched_at: new Date().toISOString(),
        },
      })
      .eq("id", scrapeRunId);

    // Registered once the run is recorded, because apify-ingest only accepts a
    // run it can find. The secret goes in the body of this request: Apify's
    // other way, a "webhooks" value in the address of the start request, would
    // leave it in every log of that address.
    const webhookRes = await callApify(
      "webhooks",
      apifyRunWebhook({
        runId: apifyRunId,
        requestUrl: `${supabaseUrl}/functions/v1/apify-ingest`,
        secret: ingestSecret,
        providerId,
        scrapeRunId,
      }),
    ).catch(() => null);
    await webhookRes?.body?.cancel();
    if (!webhookRes?.ok) {
      // Nothing would ever read the results, so stop paying for the run.
      const stopped = await callApify(
        `actor-runs/${encodeURIComponent(apifyRunId)}/abort`,
        {},
      ).catch(() => null);
      await stopped?.body?.cancel();
      return await failRun(
        `Apify webhook registration failed [${webhookRes?.status ?? "no answer"}]. Run ${apifyRunId} ${stopped?.ok ? "was stopped" : "could not be stopped"}.`,
      );
    }

    console.log(
      `[apify-scrape-provider] ${providerId} dispatched run ${apifyRunId}`,
    );

    return json({
      success: true,
      dispatched: true,
      provider_id: providerId,
      run_id: apifyRunId,
      dataset_id: datasetId,
      scrape_run_id: scrapeRunId,
    });
  } catch (err) {
    return internalErrorResponse("apify-scrape-provider", err, corsHeaders, {
      body: { success: false },
    });
  }
});
