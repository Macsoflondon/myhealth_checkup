// mhc-page-scrape — YourHealth Checkup
// 2026-09-02: write descriptionScraped straight into the customer-facing description
// field too (verbatim, no LLM rewrite) — description must always be the provider's own text.
// 2026-09-21: this file was previously deployed straight from the Supabase dashboard and
// not tracked in this repo at all — pulled in here for reviewability as part of a platform
// audit.
// Auth: ../_shared/mhc-auth.ts accepts only the x-mhc-sync-secret header, compared
// in constant time against Vault mhc_sync_secret; a ?secret= URL is refused (401).
// No secret is committed here.
//
// Run status (../_shared/scrape/run-outcome.ts): a page that answers 404 has
// answered. Any other page that gave no price makes the run "partial" and is
// named. A run that read nothing is an "error". Dry runs are not logged.
import {
  BiomarkerComparison,
  ReviewItems,
  storedMarkers,
} from "../_shared/scrape/review-items.ts";
import { loadBiomarkerNames } from "../_shared/scrape/biomarker-names.ts";
import { fetchPage, isGone } from "../_shared/scrape/page-fetch.ts";
import {
  HIDDEN_LATER,
  runAnswer,
  RunOutcome,
  unreadReason,
} from "../_shared/scrape/run-outcome.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { sameNameKey } from "../_shared/scrape/listing-rules.ts";
import { normalisedProductPath } from "../_shared/scrape/product-url.ts";
import { sitemapBatch } from "../_shared/scrape/sitemap-batch.ts";
import {
  decodeEntities,
  decodeProviderText,
  htmlToText,
} from "../_shared/scrape/html.ts";
import { parseMedicalDiagnosisTestsIncluded } from "../_shared/scrape/biomarkerParsers.ts";
import { checkMhcSyncSecret } from "../_shared/mhc-auth.ts";
import { turnaroundColumns } from "../_shared/scrape/parseTurnaround.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";

const USER_AGENT = "myhealthcheckup-sync/1.0";
/** No page is requested after this, so the run always gets to its log. */
const TIME_BUDGET_MS = 100_000;

const PROVIDERS: Record<
  string,
  {
    sitemaps: string[];
    urlMatch: RegExp;
    urlExclude: RegExp;
    batchCount: number;
  }
> = {
  "medical-diagnosis": {
    batchCount: 5,
    sitemaps: [
      "https://www.medical-diagnosis.co.uk/product-sitemap.xml",
      "https://www.medical-diagnosis.co.uk/product-sitemap2.xml",
    ],
    urlMatch: /\/exam\/(profiles|all-tests)\//i,
    urlExclude: /uncategorized|\/param/i,
  },
};

function stripTags(s: string): string {
  return htmlToText(s || "");
}
/**
 * A loose key that chooses which pages are worth reading for a test that may
 * have moved. It never decides which test a page is.
 */
function looseKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(?:blood|test|profile|kit|mix|match)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
const slugKey = (url: string): string =>
  looseKey(url.replace(/\/+$/, "").split("/").pop() ?? "");

// 2026-09-01, v4: v3's JSON-LD match was picking up this site's generic
// sitewide Organization/company description ("Medical Diagnosis is a
// private clinical pathology laboratory...") instead of a test-specific one
// — real text, valid length, but identical on every single page and useless
// as a per-test summary. Exclude it explicitly so these pages fall back to
// the position-bounded per-page slice, which does carry real per-test copy.
const GENERIC_COMPANY_BOILERPLATE = /private clinical pathology laboratory/i;

function extractJsonLdDescription(html: string): string | null {
  const matches = [
    ...html.matchAll(/"description"\s*:\s*"((?:[^"\\]|\\.)*)"/gi),
  ];
  let best: string | null = null;
  for (const m of matches) {
    // The record can carry character references ("&amp;", "&#8217;"):
    // stored as written, cards printed them as text.
    const val = decodeProviderText(
      m[1].replace(/\\\//g, "/").replace(/\\n/g, " ").replace(/\\"/g, '"'),
    )
      .replace(/\s+/g, " ")
      .trim();
    if (GENERIC_COMPANY_BOILERPLATE.test(val)) continue;
    if (val.length > 40 && (!best || val.length > best.length)) best = val;
  }
  return best && best.length > 40 ? best.slice(0, 4000) : null;
}
// 2026-10-28: the provider's own og:description carries the full verbatim
// product copy. Prefer it; the position-bounded slice captured site menus.
function decodeAttr(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}
function extractOgDescription(html: string): string | null {
  const m = html.match(/property="og:description"\s+content="([^"]+)"/i);
  if (!m) return null;
  // Medical Diagnosis encodes this tag twice ("&amp;#038;"), which left
  // "&#038;", "&#47;" and "&#8217;" in 40 stored descriptions.
  const val = decodeProviderText(m[1])
    .replace(/[ \t]+/g, " ")
    .trim();
  if (val.length < 40 || GENERIC_COMPANY_BOILERPLATE.test(val)) return null;
  return val.slice(0, 4000);
}
function extractOgImage(html: string): string | null {
  const m = html.match(/property="og:image"\s+content="(https:\/\/[^"]+)"/i);
  return m ? decodeAttr(m[1]) : null;
}
function looksLikePageFurniture(s: string): boolean {
  return /No products in the cart|Recent Posts|Kid&#8217;s Health|--!?>/i.test(
    s,
  );
}
function extractDescriptionScraped(
  html: string,
  name: string | null,
): string | null {
  const ogDesc = extractOgDescription(html);
  if (ogDesc) return ogDesc;
  const jsonLd = extractJsonLdDescription(html);
  if (jsonLd) return stripTags(jsonLd).slice(0, 4000);
  const text = stripTags(html);
  let startIdx = 0;
  if (name) {
    const idx = text.indexOf(name);
    if (idx >= 0) startIdx = idx + name.length;
  }
  const landmarks = [
    "Price:",
    "Turnaround Time",
    "Sample Requirements",
    "Tests Included",
    "Special Instructions",
    "Status:",
  ];
  let endIdx = text.length;
  for (const lm of landmarks) {
    const i = text.indexOf(lm, startIdx);
    if (i >= 0 && i < endIdx) endIdx = i;
  }
  const slice = text.slice(startIdx, endIdx).trim();
  return slice &&
    slice.length > 20 &&
    !GENERIC_COMPANY_BOILERPLATE.test(slice) &&
    !looksLikePageFurniture(slice)
    ? slice.slice(0, 4000)
    : null;
}

export function medicalDiagnosisPrice(html: string): number | null {
  const pIdx = html.search(/Price:/i);
  if (pIdx < 0) return null;
  const section =
    html
      .slice(pIdx)
      .split(/Sample Requirements|Turnaround Time|Tests Included/i)[0] ?? "";
  const amount = section.match(
    /<span\b[^>]*class=["'][^"']*\bwoocommerce-Price-amount\b[^"']*["'][^>]*>([\s\S]*?)<\/bdi>\s*<\/span>/i,
  );
  if (!amount) return null;
  const match = htmlToText(amount[1] ?? "").match(
    /^£\s*([\d,]+(?:\.\d{1,2})?)$/,
  );
  const price = match ? Number(match[1]?.replace(/,/g, "")) : NaN;
  return Number.isFinite(price) && price > 0 ? price : null;
}

export function medicalDiagnosisProductPage(
  html: string,
  finalUrl: string,
): boolean {
  try {
    const url = new URL(finalUrl);
    return (
      url.hostname.replace(/^www\./, "") === "medical-diagnosis.co.uk" &&
      /\/exam\/(profiles|all-tests)\/.+/i.test(url.pathname) &&
      /<body\b[^>]*class=["'][^"']*\bsingle-product\b/i.test(html)
    );
  } catch {
    return false;
  }
}

export const OUT_OF_STOCK_REASON =
  "out of stock on the provider site: no price shown";

/** True when the provider's page marks the product as out of stock. */
export function medicalDiagnosisOutOfStock(html: string): boolean {
  return /<body\b[^>]*class=["'][^"']*\boutofstock\b|\bclass=["'][^"']*\bproduct\b[^"']*\boutofstock\b/i.test(
    html,
  );
}

export function medicalDiagnosisCandidates(
  sitemapMatches: string[],
  storedUrls: Array<string | null>,
): string[] {
  const byPath = new Map<string, string>();
  for (const url of [...sitemapMatches, ...storedUrls]) {
    const path = normalisedProductPath(url);
    if (url && path && path !== "/" && !byPath.has(path)) byPath.set(path, url);
  }
  return [...byPath.values()];
}

/**
 * Tests whose own address has left the sitemap, by their full name. Only these
 * may be found by name, and only by the same name in full: "Testosterone"
 * (£43) used to write its price over "Testosterone Profile" (£142) in every
 * run, because the words "test" and "profile" did not count.
 */
export function medicalDiagnosisMoved<
  T extends { test_name: string; url: string | null },
>(
  active: readonly T[],
  hidden: readonly T[],
  sitemapUrls: readonly string[],
): Map<string, T> {
  const listed = new Set(sitemapUrls.map(normalisedProductPath));
  const hasLeft = ({ url }: T) => {
    const path = normalisedProductPath(url);
    return !path || path === "/" || !listed.has(path);
  };
  const activeNames = active.map((test) => sameNameKey(test.test_name));
  const moved = new Map<string, T>();
  active.forEach((test, index) => {
    const name = activeNames[index] ?? "";
    // A name two tests share says nothing about which one moved.
    if (
      hasLeft(test) &&
      activeNames.indexOf(name) === activeNames.lastIndexOf(name)
    )
      moved.set(name, test);
  });
  for (const test of hidden) {
    const name = sameNameKey(test.test_name);
    if (hasLeft(test) && !activeNames.includes(name) && !moved.has(name))
      moved.set(name, test);
  }
  return moved;
}

export function automaticRelistIds(
  changes: Array<{
    provider_test_id: string;
    change_type: string;
    created_at: string;
  }>,
  now: number,
): Set<string> {
  const manual = new Set(
    changes
      .filter((c) => c.change_type === "delisted_manual")
      .map((c) => c.provider_test_id),
  );
  return new Set(
    changes
      .filter(
        (c) =>
          c.change_type === "delisted_auto" &&
          Date.parse(c.created_at) >= now - 14 * 86400000 &&
          !manual.has(c.provider_test_id),
      )
      .map((c) => c.provider_test_id),
  );
}

function parsePage(html: string) {
  let name: string | null = null;
  const og = html.match(/property="og:title"\s+content="([^"]+)"/i);
  if (og) name = og[1].replace(/^Medical Diagnosis\s*[-–]\s*/i, "").trim();
  if (!name) {
    const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    if (h1) {
      const t = stripTags(h1[1])
        .replace(/^Medical Diagnosis\s*[-–]\s*/i, "")
        .trim();
      if (t) name = t;
    }
  }
  if (!name) {
    const t = html.match(/<title>([^<]+)<\/title>/i);
    if (t) {
      const cleaned = t[1]
        .split(/[-–|]/)[0]
        .replace(/^Medical Diagnosis\s*/i, "")
        .trim();
      if (cleaned) name = cleaned;
    }
  }
  const price = medicalDiagnosisPrice(html);
  let taText: string | null = null,
    taDays: number | null = null,
    taHours: number | null = null;
  const tIdx = html.search(/Turnaround Time/i);
  if (tIdx >= 0) {
    const seg = stripTags(html.slice(tIdx, tIdx + 400))
      .replace(/Turnaround Time:?/i, "")
      .trim();
    const val = seg
      .split(/Special Instructions|Status:|Tests Included|Sample/i)[0]
      .trim();
    const hm = val.match(/(\d+)\s*hour/i);
    const dm = val.match(/(\d+)\s*(?:working\s*)?day/i);
    if (hm) {
      taHours = parseInt(hm[1], 10);
      taText = `Results in ${taHours} hour${taHours > 1 ? "s" : ""}`;
    } else if (dm) {
      taDays = parseInt(dm[1], 10);
      taText = `Results in ${taDays} working day${taDays > 1 ? "s" : ""}`;
    }
  }
  let sample: string | null = null;
  const sIdx = html.search(/Sample Requirements/i);
  if (sIdx >= 0) {
    const sm = html
      .slice(sIdx, sIdx + 600)
      .match(/(Blood|Urine|Stool|Saliva|Swab|Semen)/i);
    if (sm) sample = sm[1];
  }
  // Read the provider's own "Tests Included" element whole. The previous
  // version searched a 6,000-character window after the first
  // case-insensitive "tests included", which on long pages is page furniture.
  const bios: string[] = parseMedicalDiagnosisTestsIncluded(html);
  const descriptionScraped = extractDescriptionScraped(html, name);
  const imageUrl = extractOgImage(html);
  return {
    imageUrl,
    name,
    price,
    taText,
    taDays,
    taHours,
    sample,
    bios,
    descriptionScraped,
  };
}

async function getUrls(cfg: {
  sitemaps: string[];
  urlMatch: RegExp;
  urlExclude: RegExp;
}): Promise<{ urls: string[]; fetchFailures: number; sitemapsTried: number }> {
  const urls: string[] = [];
  let fetchFailures = 0;
  for (const sm of cfg.sitemaps) {
    const sitemap = await fetchPage(sm, USER_AGENT);
    if (sitemap.status !== 200) {
      fetchFailures++;
      continue;
    }
    for (const m of sitemap.text.matchAll(/<loc>([^<]+)<\/loc>/gi)) {
      const url = m[1].trim();
      if (cfg.urlMatch.test(url) && !cfg.urlExclude.test(url)) urls.push(url);
    }
  }
  return {
    urls: [...new Set(urls)].sort(),
    fetchFailures,
    sitemapsTried: cfg.sitemaps.length,
  };
}

Deno.serve(
  withInvocationLog("mhc-page-scrape", async (req) => {
    const u = new URL(req.url);
    const databaseUrl = Deno.env.get("SUPABASE_URL");
    const databaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!databaseUrl || !databaseKey)
      return new Response("service unavailable", { status: 503 });
    const supabase = createClient(databaseUrl, databaseKey);
    const auth = await checkMhcSyncSecret(req, supabase, "mhc-page-scrape");
    if (!auth.ok) return new Response("unauthorized", { status: 401 });
    const startedAt = new Date().toISOString();
    const providerId = u.searchParams.get("provider") || "";
    const dry = u.searchParams.get("dry") === "1";
    const urlsOnly = u.searchParams.get("urls_only") === "1";
    const offset = parseInt(u.searchParams.get("offset") || "0", 10);
    const limit = parseInt(u.searchParams.get("limit") || "25", 10);
    const cfg = PROVIDERS[providerId];
    if (!cfg)
      return new Response(
        JSON.stringify({ ok: false, error: "unknown provider" }),
        { status: 400, headers: { "content-type": "application/json" } },
      );
    if (
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      !Number.isSafeInteger(limit) ||
      limit <= 0 ||
      Math.floor(offset / limit) >= cfg.batchCount
    )
      return new Response(
        JSON.stringify({ ok: false, error: "invalid batch position" }),
        {
          status: 400,
          headers: { "content-type": "application/json" },
        },
      );
    const { data: rows, error: rowsError } = await supabase
      .from("provider_tests")
      .select(
        "id, test_name, biomarker_count, biomarkers_list, clinic_phlebotomy_cost, image_url, url, price, is_active, in_stock",
      )
      .eq("provider_id", providerId)
      .eq("is_active", true);
    const outcome = new RunOutcome();
    // Biomarker list differences are for review, not failures (review-items.ts).
    const review = new ReviewItems();
    if (rowsError)
      outcome.noSource(`catalogue read failed: ${rowsError.message}`);
    const { data: autoChanges, error: autoError } = await supabase
      .from("product_change_log")
      .select("provider_test_id, change_type, created_at")
      .eq("provider_id", providerId)
      .eq("change_type", "delisted_auto")
      .gte("created_at", new Date(Date.now() - 14 * 86400000).toISOString());
    const autoIds = [
      ...new Set((autoChanges ?? []).map((c) => String(c.provider_test_id))),
    ];
    const { data: manualChanges, error: manualError } = autoIds.length
      ? await supabase
          .from("product_change_log")
          .select("provider_test_id, change_type, created_at")
          .eq("provider_id", providerId)
          .eq("change_type", "delisted_manual")
          .in("provider_test_id", autoIds)
      : { data: [], error: null };
    const relistIds = automaticRelistIds(
      [...(autoChanges ?? []), ...(manualChanges ?? [])],
      Date.now(),
    );
    const { data: hiddenRows, error: hiddenError } =
      relistIds.size && !autoError && !manualError
        ? await supabase
            .from("provider_tests")
            .select(
              "id, test_name, biomarker_count, biomarkers_list, clinic_phlebotomy_cost, image_url, url, price, is_active, in_stock",
            )
            .eq("provider_id", providerId)
            .eq("is_active", false)
            .in("id", [...relistIds])
        : { data: [], error: null };
    for (const error of [autoError, manualError, hiddenError]) {
      if (error)
        outcome.problem({ message: "automatic re-list catalogue read failed" });
    }
    type CatalogueRow = {
      id: string;
      test_name: string;
      biomarker_count: number | null;
      biomarkers_list: string[] | null;
      clinic_phlebotomy_cost: number | null;
      image_url: string | null;
      url: string | null;
      price: number | null;
      is_active: boolean;
      in_stock?: boolean | null;
    };
    const active = (rows ?? []) as CatalogueRow[];
    const hidden = ((hiddenRows ?? []) as CatalogueRow[]).filter((r) =>
      relistIds.has(r.id),
    );
    // The address decides which test a page is. Active identities win over
    // older hidden duplicate rows sharing their URL.
    const byPath = new Map<string, CatalogueRow>();
    for (const r of active) {
      const path = normalisedProductPath(r.url);
      if (path && path !== "/") byPath.set(path, r);
    }
    for (const r of hidden) {
      const path = normalisedProductPath(r.url);
      if (path && path !== "/" && !byPath.has(path)) byPath.set(path, r);
    }
    const {
      urls: sitemapUrls,
      fetchFailures,
      sitemapsTried,
    } = await getUrls(cfg);
    if (fetchFailures === sitemapsTried)
      outcome.noSource("sitemap fetch failed for all configured sitemaps");
    else if (fetchFailures > 0)
      outcome.problem({
        message: `${fetchFailures} of ${sitemapsTried} sitemaps could not be read`,
      });
    // An address missing from a sitemap that was not read has not left it.
    const moved =
      fetchFailures === 0
        ? medicalDiagnosisMoved(active, hidden, sitemapUrls)
        : new Map<string, CatalogueRow>();
    const movedKeys = new Set(
      [...moved.values()]
        .map((r) => looseKey(r.test_name))
        .filter((key) => key.length > 2),
    );
    const matchedUrls = sitemapUrls.filter(
      (url) =>
        byPath.has(normalisedProductPath(url) ?? "") ||
        movedKeys.has(slugKey(url)),
    );
    const {
      orderedUrls: allUrls,
      slice,
      batchIndex,
      batchCount,
      sliceSize,
    } = sitemapBatch(
      medicalDiagnosisCandidates(
        matchedUrls,
        [...byPath.values()].map((r) => r.url),
      ),
      offset,
      limit,
      cfg.batchCount,
    );
    const batchMetadata = {
      batch_index: batchIndex,
      batch_count: batchCount,
      slice_size: sliceSize,
    };
    if (urlsOnly)
      return new Response(
        JSON.stringify(
          {
            ok: true,
            matched_urls: allUrls.length,
            ...batchMetadata,
            db_active: rows?.length || 0,
            sitemap_fetch_failures: fetchFailures,
            sample_urls: allUrls.slice(0, 15),
          },
          null,
          2,
        ),
        { headers: { "content-type": "application/json" } },
      );
    const check = new BiomarkerComparison(
      review,
      await loadBiomarkerNames(supabase),
      batchIndex + 1,
    );
    const results: Record<string, unknown>[] = [];
    let written = 0,
      relisted = 0,
      matched = 0,
      outOfStock = 0,
      nameSkips = 0,
      reached = 0;
    const deadline = Date.now() + TIME_BUDGET_MS;
    for (const url of slice) {
      if (Date.now() >= deadline) break;
      reached++;
      const stored = byPath.get(normalisedProductPath(url) ?? "");
      const about = {
        url,
        ...(stored ? { test_id: stored.id, test_name: stored.test_name } : {}),
      };
      /** A listed test whose list this run could not compare, and why. */
      const notCompared = (reason: string) => {
        if (stored?.is_active) check.notCompared(stored, reason);
      };
      const page = await fetchPage(url, USER_AGENT);
      if (isGone(page.status)) {
        outcome.gone();
        notCompared("the page no longer exists");
        if (stored?.is_active)
          review.add({
            kind: "listing",
            message: `The provider's page no longer exists. ${HIDDEN_LATER}`,
            ...about,
          });
        continue;
      }
      if (page.status !== 200) {
        outcome.unread({ url, message: unreadReason(page.status) });
        notCompared(unreadReason(page.status));
        continue;
      }
      const html = page.text;
      const p = parsePage(html);
      const soldOut = medicalDiagnosisOutOfStock(html);
      if (soldOut) {
        review.add({ kind: "stock", message: OUT_OF_STOCK_REASON, ...about });
        outOfStock++;
      }
      if (
        !medicalDiagnosisProductPage(html, page.finalUrl) ||
        p.price === null
      ) {
        // Out of stock is an expected provider state, not a sync failure: it
        // goes to review_items and never makes the run partial. Only in_stock
        // is written; price, validation dates and is_active are left alone, so
        // the 72-hour stale rule (reconcile_delisted_provider_tests) still
        // delists the row if this persists.
        if (soldOut) {
          outcome.read();
          notCompared(OUT_OF_STOCK_REASON);
          if (stored && stored.in_stock !== false && !dry) {
            const { error: stockError } = await supabase
              .from("provider_tests")
              .update({ in_stock: false })
              .eq("id", stored.id)
              .eq("provider_id", providerId);
            if (stockError)
              outcome.problem({ url, message: "stock status write failed" });
          }
          continue;
        }
        outcome.unread({ url, message: "price not readable" });
        notCompared("price not readable");
        continue;
      }
      if (!p.name || p.name.includes("[PARAM]")) {
        nameSkips++;
        outcome.unread({ url, message: "no test name on the page" });
        notCompared("no test name on the page");
        continue;
      }
      outcome.read();
      const name = sameNameKey(decodeEntities(p.name));
      const row = stored ?? moved.get(name);
      if (!row) continue;
      if (!stored) {
        // Found, so no other page of this run can claim the same test. That
        // includes its old address, which often redirects to the new one.
        moved.delete(name);
        const old = normalisedProductPath(row.url) ?? "";
        if (byPath.get(old) === row) byPath.delete(old);
        review.add({
          kind: "listing",
          message:
            "The provider moved this test to a new address. We followed it.",
          url,
          test_id: row.id,
          test_name: row.test_name,
        });
      }
      matched++;
      if (results.length < 8)
        results.push({
          url,
          db_name: row.test_name,
          price: p.price,
          biomarkers: p.bios.length,
          turnaround: p.taText,
          sample: p.sample,
          sample_bios: p.bios.slice(0, 6),
          has_description: !!p.descriptionScraped,
        });
      const compared = check.compare(row, {
        list: p.bios.length > 0 ? p.bios : null,
        count: null,
        reason: "the page does not itemise what is measured",
      });
      if (!dry) {
        const upd: Record<string, unknown> = {
          url,
          scrape_source_url: url,
          url_verified: true,
          last_validated_at: new Date().toISOString(),
          scraped_at: new Date().toISOString(),
        };
        if (!row.is_active) {
          // Re-check manual exclusions immediately before restoring an inactive row.
          const { data: manual, error: manualCheckError } = await supabase
            .from("product_change_log")
            .select("id")
            .eq("provider_id", providerId)
            .eq("provider_test_id", row.id)
            .eq("change_type", "delisted_manual")
            .limit(1);
          if (manualCheckError || manual?.length || !relistIds.has(row.id))
            continue;
          upd.is_active = true;
          upd.data_status = "partial";
        }
        if (p.price && p.price > 0) {
          // Keep the stored clinic fee in the comparable total.
          const clinicFee =
            Number(row.clinic_phlebotomy_cost) > 0
              ? Number(row.clinic_phlebotomy_cost)
              : 0;
          upd.price = p.price;
          upd.base_price = p.price;
          upd.total_expected_cost = p.price + clinicFee;
          upd.price_not_stated = false;
        }
        upd.in_stock = !soldOut;
        if (compared.outcome === "fill") {
          upd.biomarker_count = compared.list.length;
          upd.biomarkers_list = compared.list;
          upd.biomarkers_not_stated = false;
        } else if (storedMarkers(row.biomarkers_list).length === 0) {
          // Page publishes no itemised list (e.g. Sputum, Stool Culture /
          // Bacteria PCR). Never invent names; flag it instead. An existing
          // list is left untouched.
          upd.biomarkers_not_stated = true;
        }
        if (p.taText) {
          upd.turnaround_days_text = p.taText;
          upd.turnaround_days = p.taDays;
          upd.turnaround_hours = p.taHours;
          upd.turnaround_not_stated = false;
          Object.assign(upd, turnaroundColumns(p.taText) ?? {});
        }
        if (p.sample) upd.sample_type = p.sample;
        // The provider's og:image is often a dead link; store it only if it loads.
        if (p.imageUrl && !row.image_url) {
          try {
            const head = await fetch(p.imageUrl, {
              method: "HEAD",
              signal: AbortSignal.timeout(10_000),
            });
            if (head.ok) upd.image_url = p.imageUrl;
          } catch {
            // Unreachable image: leave image_url empty so the neutral fallback shows.
          }
        }
        if (p.descriptionScraped) {
          upd.description_scraped = p.descriptionScraped;
          upd.description = p.descriptionScraped;
          upd.description_source = "scraped_verbatim";
          upd.description_generated_at = new Date().toISOString();
        }
        const { data: updatedRows, error } = await supabase
          .from("provider_tests")
          .update(upd)
          .eq("id", row.id)
          .eq("is_active", row.is_active)
          .select("id");
        if (!error && updatedRows?.length) {
          written++;
          if (!row.is_active) {
            relisted++;
            const { error: logError } = await supabase
              .from("product_change_log")
              .insert({
                provider_test_id: row.id,
                provider_id: providerId,
                change_type: "relisted_auto",
                old_value: { is_active: false, price: row.price },
                new_value: { is_active: true, price: p.price, url },
                changed_by: "mhc-page-scrape",
              });
            if (logError)
              outcome.problem({
                url,
                message: "automatic re-list audit write failed",
              });
          }
        } else if (error) outcome.problem({ url, message: error.message });
      }
    }
    if (reached < slice.length)
      outcome.unread({
        message: `${slice.length - reached} of ${slice.length} pages were not read in time`,
      });
    if (allUrls.length === 0 && !rowsError)
      outcome.noSource("no product page matches a listed test");
    if (!dry) {
      // Logging must never block the answer.
      const { error: logError } = await supabase.from("scrape_runs").insert({
        provider_id: providerId,
        scraper_function: "mhc-page-scrape",
        started_at: startedAt,
        finished_at: new Date().toISOString(),
        status: outcome.status,
        tests_seen: matched,
        tests_new: 0,
        tests_updated: written,
        tests_deactivated: 0,
        tests_unchanged: Math.max(0, matched - written),
        errors: outcome.errors,
        metadata: {
          ...batchMetadata,
          matched_urls: allUrls.length,
          offset,
          limit,
          matched,
          relisted,
          out_of_stock: outOfStock,
          name_extraction_failures: nameSkips,
          sitemap_fetch_failures: fetchFailures,
          sitemaps_tried: sitemapsTried,
          ...outcome.metadata(),
          ...check.metadata(),
          ...review.metadata(),
        },
      });
      if (logError) console.error("[mhc-page-scrape] run log write failed");
    }
    const answer = runAnswer(outcome.status, outcome.errors);
    return new Response(
      JSON.stringify(
        {
          ok: outcome.status !== "error",
          ...(answer.error ? { error: answer.error } : {}),
          provider: providerId,
          dry,
          matched_urls: allUrls.length,
          ...batchMetadata,
          offset,
          limit,
          processed: slice.length,
          matched,
          written,
          relisted,
          out_of_stock: outOfStock,
          status: outcome.status,
          errors: outcome.errors,
          ...outcome.metadata(),
          ...check.metadata(),
          ...review.metadata(),
          sitemap_fetch_failures: fetchFailures,
          sample: results,
        },
        null,
        2,
      ),
      {
        status: answer.httpStatus,
        headers: { "content-type": "application/json" },
      },
    );
  }),
);
