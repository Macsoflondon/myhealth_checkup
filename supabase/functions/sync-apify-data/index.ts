// sync-apify-data — manual recovery tool: re-apply a specific Apify dataset when the apify-ingest webhook is missed or fails — not part of the normal pipeline, not called from any UI.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.42.7";
import { matchesApifyRun } from "../_shared/apify-run-binding.ts";
import {
  applyProviderRows,
  type ProviderDatasetRow,
} from "../_shared/scrape/applyProviderRows.ts";
import { GENERIC_ERROR_MESSAGE } from "../_shared/errors.ts";
import { legacyGate } from "../_shared/legacy-gate.ts";
import { limitedText } from "../_shared/limited-body.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

// Only allow safe dataset ID characters (Apify IDs are alphanumeric)
const DATASET_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
// Provider IDs are slugs stored on provider_tests.provider_id
const PROVIDER_ID_RE = /^[a-z0-9][a-z0-9-]{1,63}$/;

async function isAuthorised(req: Request): Promise<boolean> {
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const cronSecret = Deno.env.get("SCRAPER_CRON_SECRET") ?? "";
  const authHeader = req.headers.get("authorization") ?? "";
  const bearer = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  // Allow service-role bearer (used by cron/admin tooling)
  if (serviceRoleKey && bearer && bearer === serviceRoleKey) return true;
  // Allow scraper cron secret via header
  const cronHeader = req.headers.get("x-cron-secret") ?? "";
  if (cronSecret && cronHeader && cronHeader === cronSecret) return true;

  // Otherwise require an authenticated admin user
  if (!bearer) return false;
  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      { global: { headers: { Authorization: `Bearer ${bearer}` } } },
    );
    const { data: userData } = await supabase.auth.getUser();
    const uid = userData?.user?.id;
    if (!uid) return false;
    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: uid,
      _role: "admin",
    });
    return isAdmin === true;
  } catch {
    return false;
  }
}

Deno.serve(async (req) => {
  const switchedOff = legacyGate();
  if (switchedOff) return switchedOff;

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (!(await isAuthorised(req))) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 401,
    });
  }

  try {
    if (req.method !== "POST")
      return new Response("Method not allowed", {
        status: 405,
        headers: corsHeaders,
      });
    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    const { datasetId, providerId } = await req.json();
    if (
      !datasetId ||
      typeof datasetId !== "string" ||
      !DATASET_ID_RE.test(datasetId)
    ) {
      return new Response(JSON.stringify({ error: "Invalid datasetId" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 400,
      });
    }
    // A provider scope is mandatory: without it a fuzzy name could overwrite
    // pricing on every provider in the catalogue.
    if (
      !providerId ||
      typeof providerId !== "string" ||
      !PROVIDER_ID_RE.test(providerId)
    ) {
      return new Response(
        JSON.stringify({ error: "Invalid or missing providerId" }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 400,
        },
      );
    }

    const { count: providerRowCount } = await supabaseClient
      .from("provider_tests")
      .select("id", { count: "exact", head: true })
      .eq("provider_id", providerId);
    if (!providerRowCount) {
      return new Response(
        JSON.stringify({ error: `Unknown providerId: ${providerId}` }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 400,
        },
      );
    }

    const apifyToken = Deno.env.get("APIFY_API_TOKEN");
    if (!apifyToken) {
      return new Response(
        JSON.stringify({ error: "APIFY_API_TOKEN is not configured" }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 500,
        },
      );
    }

    const { data: recordedRuns, error: bindingError } = await supabaseClient
      .from("scrape_runs")
      .select("provider_id, scraper_function, metadata")
      .eq("provider_id", providerId)
      .eq("scraper_function", "apify-scrape-provider")
      .contains("metadata", { apify_dataset_id: datasetId })
      .limit(2);
    if (
      bindingError ||
      !Array.isArray(recordedRuns) ||
      recordedRuns.length !== 1 ||
      !matchesApifyRun(recordedRuns[0], providerId, datasetId)
    ) {
      return new Response(
        JSON.stringify({ error: "Dataset not authorised for this provider" }),
        {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const response = await fetch(
      `https://api.apify.com/v2/datasets/${encodeURIComponent(datasetId)}/items?clean=true&format=json`,
      {
        headers: { Authorization: `Bearer ${apifyToken}` },
        signal: AbortSignal.timeout(30_000),
      },
    );
    if (!response.ok) {
      console.error(
        `[sync-apify-data] HTTP ${response.status}:`,
        (await limitedText(response)).slice(0, 500),
      );
      return new Response(
        JSON.stringify({
          error: "Apify did not hand over the results of the run.",
        }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 502,
        },
      );
    }
    const items = JSON.parse(
      await limitedText(response),
    ) as ProviderDatasetRow[];
    if (!Array.isArray(items)) {
      return new Response(
        JSON.stringify({ error: "Apify dataset did not return an array" }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 502,
        },
      );
    }

    const result = await applyProviderRows(supabaseClient, providerId, items);

    // Audit trail: mirror what apify-ingest records on success, so manual
    // dataset re-applies show up alongside normal pipeline runs.
    try {
      const now = new Date().toISOString();
      await supabaseClient.from("scrape_runs").insert({
        provider_id: providerId,
        scraper_function: "sync-apify-data",
        status: result.errors.length > 0 ? "partial" : "success",
        finished_at: now,
        tests_seen: items.length,
        tests_updated: result.updated,
        errors: result.errors.slice(0, 20),
        metadata: {
          manual_reapply: true,
          apify_dataset_id: datasetId,
          matched: result.matched,
          skipped_ambiguous: result.skipped_ambiguous,
          skipped_unmatched: result.skipped_unmatched,
        },
      });
      await supabaseClient.from("scraping_jobs").upsert(
        {
          provider_id: providerId,
          status: "completed",
          error_message: null,
          last_scraped: now,
          last_test_count: result.updated,
        },
        { onConflict: "provider_id" },
      );
    } catch (auditError) {
      console.error(
        "[sync-apify-data] audit write failed:",
        (auditError as Error).message,
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        provider_id: providerId,
        dataset_id: datasetId,
        items: items.length,
        matched: result.matched,
        updated: result.updated,
        skipped_ambiguous: result.skipped_ambiguous,
        skipped_unmatched: result.skipped_unmatched,
        unmatched: result.unmatched.slice(0, 100),
        errors: result.errors.slice(0, 20),
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      },
    );
  } catch (error) {
    // The caller still reads a 400, as before. The detail is in the log.
    console.error("[sync-apify-data]", (error as Error).message);
    return new Response(JSON.stringify({ error: GENERIC_ERROR_MESSAGE }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 400,
    });
  }
});
