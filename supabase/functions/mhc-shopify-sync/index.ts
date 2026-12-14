// mhc-shopify-sync — generic Shopify catalogue sync for myhealth checkup.
// Handles providers whose product .json has sparse tags (Clinilabs, Lola).
// Captures reliably-available fields: base_price, test_name, url, category. Never fabricates biomarkers/turnaround.
//
// 2026-09-01: capture body_html into description_scraped. Shopify already
// includes body_html in the same /products.json response this function was
// already fetching and parsing — this is a zero-extra-request change, not a
// new crawl.
// 2026-09-02: write description_scraped straight into the customer-facing
// description field too (verbatim, no LLM rewrite) — per explicit product
// decision, description must always be the provider's own text, never an
// AI paraphrase. generate-test-descriptions (the AI-rewrite function) must
// not be invoked against this provider's rows any more.
// 2026-09-21: this file was previously deployed straight from the Supabase dashboard and
// not tracked in this repo at all — pulled in here for reviewability as part of a platform
// audit.
// Auth: ../_shared/mhc-auth.ts accepts only the x-mhc-sync-secret header, compared
// in constant time against Vault mhc_sync_secret; a ?secret= URL is refused (401).
// No secret is committed here.
// 2026-12-14: a feed with no products is a failed run ("Shopify product feed
// empty"), never a success, and nothing is deactivated. Lola Health left
// Shopify around 10/12/2026 (its /products.json is now an empty array), so an
// empty Lola feed also starts the page-by-page fallback in
// ../_shared/scrape/lola-fallback.ts. Clinilabs keeps the feed path only.
import { createClient } from "npm:@supabase/supabase-js@2";
import { getErrorMessage, internalErrorResponse } from "../_shared/errors.ts";
import { htmlToText } from "../_shared/scrape/html.ts";
import { checkMhcSyncSecret } from "../_shared/mhc-auth.ts";
import { turnaroundColumns } from "../_shared/scrape/parseTurnaround.ts";
import {
  fetchShopifyFeedPage,
  shopifyFeedUrl,
  type ShopifyProduct,
  type ShopifyVariant,
} from "../_shared/scrape/shopify-feed.ts";
import {
  runLolaFallback,
  type LolaFallbackReport,
  type LolaStoredRow,
} from "../_shared/scrape/lola-fallback.ts";
import {
  hasLolaVariantFlags,
  isLolaTestProduct,
  lolaPanelBiomarkers,
  lolaPriceModel,
  lolaSampleType,
  lolaTurnaround,
} from "../_shared/scrape/lola-catalogue.ts";

declare const EdgeRuntime:
  { waitUntil: (task: Promise<unknown>) => void } | undefined;

/**
 * Lola fallback writes are OFF. While false the fallback changes nothing in
 * provider_tests: it only records what it found in scrape_runs.metadata
 * (products found, matched, unmatched and up to 20 sample prices). Turning
 * this on lets it update price and availability on matched rows, and nothing
 * else. It never deactivates a row either way.
 */
export const LOLA_FALLBACK_WRITES = false;
export const EMPTY_FEED_MESSAGE = "Shopify product feed empty";
const SYNC_USER_AGENT =
  "myhealthcheckup-comparison-bot/1.0 (+https://myhealthcheckup.co.uk)";
const LOLA_FALLBACK_BUDGET_MS = 300_000;
const LOLA_PAGE_TIMEOUT_MS = 10_000;

// deno-lint-ignore no-explicit-any
type Db = any;

async function lolaFallback(supabase: Db, runId: string | null) {
  let report: LolaFallbackReport | { error: string };
  try {
    const { data, error } = await supabase
      .from("provider_tests")
      .select("id, url, price, in_stock")
      .eq("provider_id", "lola-health")
      .eq("is_active", true)
      .limit(1000);
    if (error) throw new Error("catalogue read failed");
    report = await runLolaFallback({
      fetchText: async (pageUrl) => {
        try {
          const res = await fetch(pageUrl, {
            headers: {
              "User-Agent": SYNC_USER_AGENT,
              Accept: "text/html,application/xml,*/*",
            },
            redirect: "follow",
            signal: AbortSignal.timeout(LOLA_PAGE_TIMEOUT_MS),
          });
          return { status: res.status, text: await res.text() };
        } catch {
          return { status: 0, text: "" };
        }
      },
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      now: Date.now,
      deadline: Date.now() + LOLA_FALLBACK_BUDGET_MS,
      rows: (data ?? []) as LolaStoredRow[],
      writes: LOLA_FALLBACK_WRITES,
      // Price and availability only. Never is_active.
      update: async (id, patch) => {
        if (!LOLA_FALLBACK_WRITES) return false;
        const { error: updateError } = await supabase
          .from("provider_tests")
          .update(patch)
          .eq("id", id);
        return !updateError;
      },
    });
  } catch (e) {
    report = { error: getErrorMessage(e).slice(0, 200) };
  }
  if (!runId) return report;
  try {
    await supabase
      .from("scrape_runs")
      .update({
        metadata: {
          feed_empty: true,
          lola_fallback: { ...report, finished_at: new Date().toISOString() },
        },
      })
      .eq("id", runId);
  } catch (e) {
    console.error(
      "[mhc-shopify-sync] fallback metadata write failed:",
      getErrorMessage(e),
    );
  }
  return report;
}

function stripHtml(html: string | null | undefined): string | null {
  if (!html) return null;
  const text = htmlToText(html);
  return text ? text.slice(0, 4000) : null;
}

// per-provider config
const PROVIDERS: Record<
  string,
  {
    domain: string;
    junk: (title: string, ptype: string, tags: string[]) => boolean;
  }
> = {
  clinilabs: {
    domain: "https://www.clinilabs.co.uk",
    junk: (title, ptype, tags) =>
      ptype.toLowerCase() === "giftcard" ||
      tags.includes("giftcard") ||
      /gift ?card|phlebotomy|venous draw/i.test(title),
  },
  "lola-health": {
    domain: "https://lolahealth.com",
    // Allowlist first: Lola's feed also sells medicines (see lola-catalogue.ts).
    junk: (title, ptype, tags) =>
      !isLolaTestProduct(ptype) ||
      ptype.toLowerCase() === "giftcard" ||
      tags.includes("giftcard") ||
      tags.includes("category:gift-card") ||
      /gift ?card|membership|deposit|e-?voucher|nmn|supplement|consultation|top ?up|biological kit/i.test(
        title,
      ),
  },
};

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const auth = await checkMhcSyncSecret(req, supabase, "mhc-shopify-sync");
  if (!auth.ok) {
    return new Response(JSON.stringify({ error: "unauthorised" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }
  const provider = url.searchParams.get("provider") ?? "";
  const cfg = PROVIDERS[provider];
  if (!cfg)
    return new Response(
      JSON.stringify({ error: `unknown provider '${provider}'` }),
      { status: 400, headers: { "Content-Type": "application/json" } },
    );

  const page = parseInt(url.searchParams.get("page") ?? "1", 10);
  const limit = Math.min(
    parseInt(url.searchParams.get("limit") ?? "250", 10),
    250,
  );
  const dryRun = url.searchParams.get("dry") === "1";

  const started = new Date().toISOString();
  let runId: string | null = null;
  if (!dryRun) {
    try {
      const { data } = await supabase
        .from("scrape_runs")
        .insert({
          provider_id: provider,
          scraper_function: "mhc-shopify-sync",
          status: "running",
          started_at: started,
        })
        .select("id")
        .single();
      runId = data?.id ?? null;
    } catch (e) {
      console.error(
        "[mhc-shopify-sync] scrape_runs write failed:",
        getErrorMessage(e),
      );
    }
  }

  let seen = 0,
    updated = 0,
    inserted = 0,
    skippedJunk = 0,
    noPrice = 0;
  const errors: string[] = [];
  const sample: unknown[] = [];

  try {
    // Falls back to the database's copy when Shopify refuses the edge (429).
    const feed = await fetchShopifyFeedPage(
      shopifyFeedUrl(cfg.domain, page, limit),
      supabase,
      {
        headers: { "User-Agent": SYNC_USER_AGENT },
      },
    );
    const products: ShopifyProduct[] = feed.products;

    // A first page with no products is a failed run, not an empty success.
    // Nothing is written to provider_tests and nothing is deactivated.
    if (page === 1 && products.length === 0) {
      if (runId) {
        try {
          await supabase
            .from("scrape_runs")
            .update({
              status: "error",
              finished_at: new Date().toISOString(),
              tests_seen: 0,
              tests_updated: 0,
              errors: [{ message: EMPTY_FEED_MESSAGE }],
              metadata: { feed_empty: true, feed_source: feed.source },
            })
            .eq("id", runId);
        } catch (e) {
          console.error(
            "[mhc-shopify-sync] scrape_runs write failed:",
            getErrorMessage(e),
          );
        }
      }
      let fallback: "not_applicable" | "started" | "finished" =
        "not_applicable";
      if (provider === "lola-health" && !dryRun) {
        const task = lolaFallback(supabase, runId);
        if (typeof EdgeRuntime !== "undefined") {
          EdgeRuntime.waitUntil(task);
          fallback = "started";
        } else {
          await task;
          fallback = "finished";
        }
      }
      return new Response(
        JSON.stringify({
          ok: false,
          provider,
          dry: dryRun,
          page,
          feed_source: feed.source,
          seen: 0,
          error: EMPTY_FEED_MESSAGE,
          lola_fallback: fallback,
          lola_fallback_writes:
            provider === "lola-health" ? LOLA_FALLBACK_WRITES : undefined,
        }),
        { headers: { "Content-Type": "application/json" } },
      );
    }

    for (const p of products) {
      seen++;
      const handle: string = p.handle ?? "";
      const productUrl = `${cfg.domain}/products/${handle}`;
      const tags: string[] = Array.isArray(p.tags)
        ? p.tags.map((t: string) => String(t).toLowerCase())
        : String(p.tags ?? "")
            .split(",")
            .map((t) => t.trim().toLowerCase());
      const ptype: string = p.product_type ?? "";
      const title: string = p.title ?? "";

      if (cfg.junk(title, ptype, tags)) {
        skippedJunk++;
        if (!dryRun)
          await supabase
            .from("provider_tests")
            .update({ is_active: false })
            .eq("provider_id", provider)
            .eq("url", productUrl);
        continue;
      }

      // Lola: kit-price model (migration 20261005004752). price is the cheapest
      // variant; clinic and home phlebotomy fees are stored separately.
      const lola =
        provider === "lola-health"
          ? lolaPriceModel(
              (Array.isArray(p?.variants) ? p.variants : []).map(
                (v: ShopifyVariant) => ({
                  title: String(v?.title ?? ""),
                  price: v?.price,
                }),
              ),
            )
          : null;
      const basePrice = lola
        ? lola.price
        : parseFloat(p?.variants?.[0]?.price ?? "");
      if (!Number.isFinite(basePrice) || basePrice <= 0) {
        noPrice++;
        continue;
      }

      const category = ptype || (tags[0] ?? null);
      const descriptionScraped = stripHtml(p.body_html);
      const row: Record<string, unknown> = {
        provider_id: provider,
        test_name: title,
        url: productUrl,
        scrape_source_url: productUrl,
        base_price: basePrice,
        price: basePrice,
        category: category,
        // Non-Lola: collection fees unknown for these, so TEC = base for now.
        total_expected_cost: lola ? lola.total_expected_cost : basePrice,
        collection_fee: 0,
        is_active: true,
        last_validated_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      // Feed publishes no turnaround; only non-Lola rows default to not stated.
      if (!lola) row.turnaround_unit = "not_stated";
      if (lola) {
        row.clinic_phlebotomy_cost = lola.clinic_phlebotomy_cost;
        row.home_phlebotomy_cost = lola.home_phlebotomy_cost;
        // Multi-variant products only. Single-variant rows keep their stored
        // flags and sample type (GutID = Stool, Urinalysis = Urine).
        if (hasLolaVariantFlags(lola)) {
          row.clinic_visit_available = lola.clinic_visit_available;
          row.home_phlebotomy_option = lola.home_phlebotomy_option;
          row.home_kit_available = lola.home_kit_available;
          const sampleType = lolaSampleType(lola);
          if (sampleType) row.sample_type = sampleType;
        }
      }
      if (descriptionScraped) {
        row.description_scraped = descriptionScraped;
        row.description = descriptionScraped;
        row.description_source = "scraped_verbatim";
        row.description_generated_at = new Date().toISOString();
      }

      if (dryRun) {
        if (sample.length < 6)
          sample.push({
            handle,
            title,
            basePrice,
            total_expected_cost: row.total_expected_cost,
            clinic_phlebotomy_cost: row.clinic_phlebotomy_cost ?? null,
            category,
            has_description: !!descriptionScraped,
          });
        continue;
      }

      const existing = (
        await supabase
          .from("provider_tests")
          .select("id")
          .eq("provider_id", provider)
          .eq("url", productUrl)
          .maybeSingle()
      ).data;
      let rowId: string | null = null;
      if (existing?.id) {
        const { error } = await supabase
          .from("provider_tests")
          .update(row)
          .eq("id", existing.id);
        if (error) {
          errors.push(`${handle}: ${error.message}`);
          continue;
        }
        rowId = existing.id;
        updated++;
      } else {
        // Lola: turnaround and panel biomarkers come from the catalogue only
        // when a product is new. Updates leave them alone, so hand corrections
        // made since (as for Peak Insights 70) are never overwritten.
        const panel =
          provider === "lola-health" ? lolaPanelBiomarkers(title) : null;
        const insertRow =
          provider === "lola-health"
            ? {
                ...row,
                turnaround_days_text: lolaTurnaround(title),
                turnaround_not_stated: false,
                // Store raw/days/hours/unit only when the text parses.
                turnaround_raw: null,
                ...(turnaroundColumns(lolaTurnaround(title)) ?? {}),
                ...(panel
                  ? {
                      biomarkers_list: panel,
                      biomarker_count: panel.length,
                      biomarkers_not_stated: false,
                    }
                  : {}),
              }
            : row;
        const { data: ins, error } = await supabase
          .from("provider_tests")
          .insert(insertRow)
          .select("id")
          .single();
        if (!error) {
          rowId = ins?.id ?? null;
          inserted++;
        } else if (
          error.code === "23505" ||
          /duplicate key/i.test(error.message)
        ) {
          const { data: conflict } = await supabase
            .from("provider_tests")
            .select("id")
            .eq("provider_id", provider)
            .eq("test_name", title)
            .eq("is_active", true)
            .maybeSingle();
          if (conflict?.id) {
            const { error: updErr } = await supabase
              .from("provider_tests")
              .update(row)
              .eq("id", conflict.id);
            if (updErr) {
              errors.push(`${handle}: ${updErr.message}`);
              continue;
            }
            rowId = conflict.id;
            updated++;
          } else {
            errors.push(`${handle}: ${error.message}`);
            continue;
          }
        } else {
          errors.push(`${handle}: ${error.message}`);
          continue;
        }
      }
      try {
        await supabase.from("provider_test_history").insert({
          provider_test_id: rowId,
          provider_id: provider,
          test_name: title,
          price: row.price,
          total_expected_cost: row.total_expected_cost,
          scrape_source_url: productUrl,
        });
      } catch (e) {
        console.error(
          "[mhc-shopify-sync] provider_test_history write failed:",
          getErrorMessage(e),
        );
      }
    }

    const hasMore = products.length === limit;
    if (runId) {
      try {
        await supabase
          .from("scrape_runs")
          .update({
            status: errors.length ? "partial" : "success",
            finished_at: new Date().toISOString(),
            tests_seen: seen,
            tests_updated: updated + inserted,
            errors: errors.slice(0, 20),
          })
          .eq("id", runId);
      } catch (e) {
        console.error(
          "[mhc-shopify-sync] scrape_runs write failed:",
          getErrorMessage(e),
        );
      }
    }

    return new Response(
      JSON.stringify({
        ok: true,
        provider,
        dry: dryRun,
        page,
        feed_source: feed.source,
        seen,
        updated,
        inserted,
        skipped_junk: skippedJunk,
        skipped_no_price: noPrice,
        errors: errors.slice(0, 10),
        has_more: hasMore,
        next_page: hasMore ? page + 1 : null,
        sample,
      }),
      { headers: { "Content-Type": "application/json" } },
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (runId) {
      try {
        await supabase
          .from("scrape_runs")
          .update({
            status: "error",
            finished_at: new Date().toISOString(),
            tests_seen: seen,
            errors: [{ message: msg }],
          })
          .eq("id", runId);
      } catch (e) {
        console.error(
          "[mhc-shopify-sync] scrape_runs write failed:",
          getErrorMessage(e),
        );
      }
    }
    return internalErrorResponse(
      "mhc-shopify-sync",
      e,
      {},
      { body: { ok: false, provider, page, seen } },
    );
  }
});
