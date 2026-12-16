// mhc-shopify-sync — generic Shopify catalogue sync for myhealth checkup.
// Handles providers whose product .json has sparse tags (Clinilabs).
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
// Shopify around 10/12/2026, so ?provider=lola-health no longer reads a feed:
// it runs the sitemap and product-page sync in
// ../_shared/scrape/lola-page-sync.ts. Clinilabs keeps the feed path.
import { createClient } from "npm:@supabase/supabase-js@2";
import { getErrorMessage, internalErrorResponse } from "../_shared/errors.ts";
import { htmlToText } from "../_shared/scrape/html.ts";
import { checkMhcSyncSecret } from "../_shared/mhc-auth.ts";
import {
  fetchShopifyFeedPage,
  shopifyFeedUrl,
  type ShopifyProduct,
} from "../_shared/scrape/shopify-feed.ts";
import {
  LOLA_IMAGE_MAX_BYTES,
  type LolaCategoryMap,
  lolaImageObject,
  runLolaPageSync,
  type LolaNewRow,
  type LolaPageSyncReport,
  type LolaStoredRow,
} from "../_shared/scrape/lola-page-sync.ts";
import { clinilabsSingleMarker } from "../_shared/scrape/provider-markers.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import { acknowledgeBrokenUrlAlertsFor } from "../_shared/scrape/broken-url-alerts.ts";

declare const EdgeRuntime:
  { waitUntil: (task: Promise<unknown>) => void } | undefined;

/**
 * Lola page sync writes are ON. Matched rows get price, base_price,
 * total_expected_cost, in_stock and fresh last_validated_at / scraped_at.
 * A page with collection variants also sets the collection fee type, the fee
 * amount and both draw costs; the total follows expectedTotal().
 * Eligible new blood tests are inserted; gift cards and MRI scans never
 * are (rule in ../_shared/scrape/lola-page-sync.ts). With this false
 * the sync writes nothing to provider_tests and only records what it found.
 */
export const LOLA_PAGE_SYNC_WRITES = true;
export const EMPTY_FEED_MESSAGE = "Shopify product feed empty";
const SYNC_USER_AGENT =
  "myhealthcheckup-comparison-bot/1.0 (+https://myhealthcheckup.co.uk)";
const LOLA_PAGE_SYNC_BUDGET_MS = 300_000;
const LOLA_PAGE_TIMEOUT_MS = 10_000;
const LOLA = "lola-health";

// deno-lint-ignore no-explicit-any
type Db = any;

/** Row ids the last completed Lola run found gone (first of the two runs). */
async function lolaPreviousPending(
  supabase: Db,
  runId: string | null,
): Promise<string[]> {
  const { data } = await supabase
    .from("scrape_runs")
    .select("id, metadata")
    .eq("provider_id", LOLA)
    .eq("scraper_function", "mhc-shopify-sync")
    .in("status", ["success", "partial"])
    .order("started_at", { ascending: false })
    .limit(3);
  const previous = ((data ?? []) as Array<{ id: string; metadata: unknown }>)
    .filter((run) => run.id !== runId)
    .map((run) => run.metadata as Record<string, unknown> | null)
    .find((metadata) => metadata && metadata["dry_run"] !== true);
  const sync = previous?.["lola_page_sync"] as
    { delisting?: { pending_ids?: unknown } } | undefined;
  const ids = sync?.delisting?.pending_ids;
  return Array.isArray(ids)
    ? ids.filter((id): id is string => typeof id === "string")
    : [];
}

const IMAGE_BUCKET = "provider-test-images";

/**
 * Copies a new row's image from Lola into our storage and points the row at
 * the copy, as the other 104 Lola images are stored. Returns why it failed,
 * or null. On failure the row keeps Lola's own image address.
 */
async function copyLolaImage(
  supabase: Db,
  rowId: string,
  sourceUrl: string,
): Promise<string | null> {
  try {
    const res = await fetch(sourceUrl, {
      headers: { "User-Agent": SYNC_USER_AGENT, Accept: "image/*" },
      signal: AbortSignal.timeout(LOLA_PAGE_TIMEOUT_MS),
    });
    if (!res.ok) {
      await res.body?.cancel();
      return `image answered HTTP ${res.status}`;
    }
    const target = lolaImageObject(rowId, res.headers.get("content-type"));
    if (!target) {
      await res.body?.cancel();
      return "image type not accepted";
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length === 0 || bytes.length > LOLA_IMAGE_MAX_BYTES)
      return "image empty or over 5 MB";
    const upload = await supabase.storage
      .from(IMAGE_BUCKET)
      .upload(target.path, bytes, {
        contentType: target.contentType,
        upsert: true,
        cacheControl: "31536000",
      });
    if (upload.error) return "image upload failed";
    const publicUrl = supabase.storage
      .from(IMAGE_BUCKET)
      .getPublicUrl(target.path).data.publicUrl;
    const { error } = await supabase
      .from("provider_tests")
      .update({ image_url: publicUrl, image_is_stock: false })
      .eq("id", rowId)
      .eq("provider_id", LOLA);
    return error ? "image address update failed" : null;
  } catch {
    return "image could not be fetched";
  }
}

async function lolaPageSync(
  supabase: Db,
  runId: string | null,
  writes: boolean,
) {
  let report: LolaPageSyncReport | null = null;
  let failure: string | null = null;
  const writeErrors: string[] = [];
  let alertsClosed = 0;
  try {
    const { data, error } = await supabase
      .from("provider_tests")
      .select(
        "id, url, test_name, price, total_expected_cost, in_stock, clinic_phlebotomy_cost, home_phlebotomy_cost, collection_fee_type, collection_fee_amount, clinical_review_type, clinical_review_fee, home_kit_available, clinic_visit_available, home_phlebotomy_option, is_active, lab_ukas_accredited, lab_cqc_regulated, lab_iso15189",
      )
      .eq("provider_id", LOLA)
      .order("last_validated_at", { ascending: true, nullsFirst: true })
      .limit(2000);
    if (error) throw new Error("catalogue read failed");
    type Stored = LolaStoredRow & Record<string, unknown>;
    const stored = (data ?? []) as Stored[];
    const active = stored.filter((row) => row["is_active"] !== false);
    // Accreditation is a provider fact the owner signed off. A new row takes
    // it only when every active Lola row states the same value.
    const providerFacts: Record<string, boolean> = {};
    for (const key of [
      "lab_ukas_accredited",
      "lab_cqc_regulated",
      "lab_iso15189",
    ]) {
      const values = new Set(active.map((row) => row[key]));
      const [only] = [...values];
      if (values.size === 1 && typeof only === "boolean")
        providerFacts[key] = only;
    }
    // The existing section mapping decides a new row's category.
    const categoryMap: LolaCategoryMap = {};
    const { data: sections, error: sectionError } = await supabase
      .from("provider_section_category_map")
      .select("source_section, canonical_category, needs_review")
      .eq("provider_id", LOLA)
      .limit(500);
    if (sectionError) throw new Error("category mapping read failed");
    for (const section of (sections ?? []) as Array<{
      source_section: string;
      canonical_category: string;
      needs_review: boolean;
    }>)
      categoryMap[section.source_section] = {
        canonical_category: section.canonical_category,
        needs_review: section.needs_review === true,
      };
    report = await runLolaPageSync({
      categoryMap,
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
          return {
            status: res.status,
            text: await res.text(),
            finalUrl: res.url || pageUrl,
          };
        } catch {
          return { status: 0, text: "", finalUrl: pageUrl };
        }
      },
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      now: Date.now,
      deadline: Date.now() + LOLA_PAGE_SYNC_BUDGET_MS,
      rows: active,
      inactiveUrls: stored
        .filter((row) => row["is_active"] === false && row.url)
        .map((row) => String(row.url)),
      writes,
      insert: async (row: LolaNewRow) => {
        if (!writes) return false;
        const { data: created, error: insertError } = await supabase
          .from("provider_tests")
          .insert({ ...row, ...providerFacts })
          .select("id")
          .maybeSingle();
        if (insertError || !created?.id) {
          writeErrors.push(
            insertError?.code === "23505"
              ? `${row.test_name}: a row with this name or address already exists`
              : !insertError
                ? `${row.test_name}: on the exclusion list, not added`
                : `${row.test_name}: insert failed`,
          );
          return false;
        }
        // The image is copied into our storage in the same run.
        const imageUrl = row["image_url"];
        if (typeof imageUrl === "string" && imageUrl) {
          const imageProblem = await copyLolaImage(
            supabase,
            created.id,
            imageUrl,
          );
          if (imageProblem)
            writeErrors.push(`${row.test_name}: ${imageProblem}`);
        }
        try {
          await supabase.from("provider_test_history").insert({
            provider_test_id: created.id,
            provider_id: LOLA,
            test_name: row.test_name,
            price: row.price,
            total_expected_cost: row.total_expected_cost,
            scrape_source_url: row.url,
          });
          await supabase.from("product_change_log").insert({
            provider_test_id: created.id,
            provider_id: LOLA,
            change_type: "listed_auto",
            old_value: null,
            new_value: {
              is_active: true,
              test_name: row.test_name,
              price: row.price,
              url: row.url,
              is_addon: row.is_addon,
              category: row["canonical_category"] ?? null,
              category_review: !row["canonical_category"],
            },
            changed_by: "mhc-shopify-sync",
            scrape_run_id: runId,
          });
        } catch (e) {
          console.error(
            "[mhc-shopify-sync] new product log write failed:",
            getErrorMessage(e),
          );
        }
        return true;
      },
      previousPendingIds: writes
        ? await lolaPreviousPending(supabase, runId)
        : [],
      update: async (row, patch, changed) => {
        if (!writes) return false;
        const { error: updateError } = await supabase
          .from("provider_tests")
          .update(patch)
          .eq("id", row.id)
          .eq("provider_id", LOLA);
        if (updateError) {
          writeErrors.push(`${row.test_name ?? row.id}: update failed`);
          return false;
        }
        if (changed) {
          try {
            await supabase.from("provider_test_history").insert({
              provider_test_id: row.id,
              provider_id: LOLA,
              test_name: row.test_name,
              price: patch.price,
              total_expected_cost: patch.total_expected_cost,
              scrape_source_url: row.url,
            });
          } catch (e) {
            console.error(
              "[mhc-shopify-sync] provider_test_history write failed:",
              getErrorMessage(e),
            );
          }
        }
        return true;
      },
      deactivate: async (row, reason) => {
        if (!writes) return false;
        const { error: updateError } = await supabase
          .from("provider_tests")
          .update({
            is_active: false,
            data_status: "stale",
            updated_at: new Date().toISOString(),
          })
          .eq("id", row.id)
          .eq("provider_id", LOLA);
        if (updateError) {
          writeErrors.push(`${row.test_name ?? row.id}: deactivation failed`);
          return false;
        }
        // A delisted test closes its open broken_url alerts in the same run.
        try {
          alertsClosed += await acknowledgeBrokenUrlAlertsFor(
            supabase,
            LOLA,
            row.test_name,
          );
        } catch (e) {
          console.error(
            "[mhc-shopify-sync] broken_url alert close failed:",
            getErrorMessage(e),
          );
        }
        try {
          await supabase.from("product_change_log").insert({
            provider_test_id: row.id,
            provider_id: LOLA,
            change_type: "delisted_auto",
            old_value: {
              is_active: true,
              test_name: row.test_name,
              price: row.price,
              url: row.url,
            },
            new_value: { is_active: false, reason },
            changed_by: "mhc-shopify-sync",
            scrape_run_id: runId,
          });
        } catch (e) {
          console.error(
            "[mhc-shopify-sync] product_change_log write failed:",
            getErrorMessage(e),
          );
        }
        return true;
      },
    });
  } catch (e) {
    failure = getErrorMessage(e).slice(0, 200);
  }
  const fatal = failure ?? report?.error ?? null;
  // Pages that could not be read are real failures; delisting is not.
  const errors = [
    ...(fatal ? [{ message: fatal }] : []),
    ...(report?.failed_pages ?? []).map((page) => ({
      test: page.handle,
      message: page.reason,
    })),
    ...writeErrors.map((message) => ({ message })),
  ].slice(0, 20);
  const status = fatal ? "error" : errors.length ? "partial" : "success";
  if (runId) {
    try {
      await supabase
        .from("scrape_runs")
        .update({
          status,
          finished_at: new Date().toISOString(),
          tests_seen:
            (report?.matched ?? 0) + (report?.new_products.added.length ?? 0),
          tests_new: report?.new_products.added.length ?? 0,
          tests_updated: writes ? (report?.updated ?? 0) : 0,
          tests_unchanged: writes
            ? (report?.unchanged ?? 0)
            : (report?.matched ?? 0),
          tests_deactivated: report?.delisting.deactivated.length ?? 0,
          errors,
          metadata: {
            source: "lola-page-sync",
            dry_run: !writes,
            broken_url_alerts_closed: alertsClosed,
            review_items: (report?.review_items ?? []).slice(0, 50),
            review_count: report?.review_items.length ?? 0,
            lola_page_sync: report ?? { error: fatal },
          },
        })
        .eq("id", runId);
    } catch (e) {
      console.error(
        "[mhc-shopify-sync] scrape_runs write failed:",
        getErrorMessage(e),
      );
    }
  }
  return { status, report };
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
};

Deno.serve(
  withInvocationLog("mhc-shopify-sync", async (req: Request) => {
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
  if (provider === LOLA) {
    // Lola has no feed. ?dry=1 reads the pages and writes nothing.
    const writes =
      LOLA_PAGE_SYNC_WRITES && url.searchParams.get("dry") !== "1";
    let lolaRunId: string | null = null;
    try {
      const { data } = await supabase
        .from("scrape_runs")
        .insert({
          provider_id: LOLA,
          scraper_function: "mhc-shopify-sync",
          status: "running",
          started_at: new Date().toISOString(),
          metadata: { source: "lola-page-sync", dry_run: !writes },
        })
        .select("id")
        .single();
      lolaRunId = data?.id ?? null;
    } catch (e) {
      console.error(
        "[mhc-shopify-sync] scrape_runs write failed:",
        getErrorMessage(e),
      );
    }
    const task = lolaPageSync(supabase, lolaRunId, writes);
    let outcome: Awaited<typeof task> | null = null;
    // The sync outlasts the caller's timeout, so it finishes in the background.
    if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(task);
    else outcome = await task;
    return new Response(
      JSON.stringify({
        ok: true,
        provider,
        mode: "page-sync",
        writes,
        run_id: lolaRunId,
        state: outcome ? "finished" : "started",
        status: outcome?.status,
      }),
      { headers: { "Content-Type": "application/json" } },
    );
  }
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
      return new Response(
        JSON.stringify({
          ok: false,
          provider,
          dry: dryRun,
          page,
          feed_source: feed.source,
          seen: 0,
          error: EMPTY_FEED_MESSAGE,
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

      const basePrice = parseFloat(p?.variants?.[0]?.price ?? "");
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
        // Collection fees are unknown from the feed, so TEC = base for now.
        total_expected_cost: basePrice,
        collection_fee: 0,
        is_active: true,
        last_validated_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      // The feed publishes no turnaround.
      row.turnaround_unit = "not_stated";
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
          .select("id, biomarkers_list, biomarker_count")
          .eq("provider_id", provider)
          .eq("url", productUrl)
          .maybeSingle()
      ).data;
      // Clinilabs "Single Marker" products: the analyte itself, and only when
      // the stored list is empty. A stated count is never overwritten.
      const single =
        provider === "clinilabs"
          ? clinilabsSingleMarker({ handle, title, product_type: ptype })
          : null;
      const storedList = existing?.biomarkers_list;
      if (
        single &&
        (!existing || !Array.isArray(storedList) || storedList.length === 0)
      ) {
        row.biomarkers_list = [single];
        row.biomarkers_not_stated = false;
        if (!existing || existing.biomarker_count == null)
          row.biomarker_count = 1;
      }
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
        const { data: ins, error } = await supabase
          .from("provider_tests")
          .insert(row)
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
  }),
);
