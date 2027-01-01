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
  type PublishedMarkers,
  ReviewItems,
  storedMarkers,
} from "../_shared/scrape/review-items.ts";
import { loadBiomarkerNames } from "../_shared/scrape/biomarker-names.ts";
import { isGone, pageReader } from "../_shared/scrape/page-fetch.ts";
import { Removals } from "../_shared/scrape/removals.ts";
import {
  HIDDEN_LATER,
  NO_PRICE,
  runAnswer,
  RunOutcome,
  unreadReason,
} from "../_shared/scrape/run-outcome.ts";
import {
  changedColumns,
  refusedWrite,
  stampChecked,
  writeRemovals,
} from "../_shared/scrape/stored-changes.ts";
import { SYNC_USER_AGENT } from "../_shared/scrape/user-agent.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  type ListingFacts,
  newListing,
  notStated,
  REFRESHED_COLUMNS,
  type ShopSection,
  wasPriceColumns,
} from "../_shared/scrape/listing-row.ts";
import { HeldPrices } from "../_shared/scrape/held-prices.ts";
import {
  notATestTitle,
  type Rename,
  sameNameKey,
} from "../_shared/scrape/listing-rules.ts";
import {
  addListing,
  bringBackListing,
  CATALOGUE_CUT,
  CATALOGUE_LIMIT,
  followRename,
  type ListingWriter,
  readRetired,
} from "../_shared/scrape/listing-writes.ts";
import {
  productPicture,
  sharedPictures,
} from "../_shared/scrape/listing-image.ts";
import { normalisedProductPath } from "../_shared/scrape/product-url.ts";
import { sitemapBatch } from "../_shared/scrape/sitemap-batch.ts";
import { clinicianReview } from "../_shared/scrape/clinician-review.ts";
import {
  descriptionColumns,
  descriptionFromHtml,
  descriptionFromText,
} from "../_shared/scrape/description.ts";
import {
  decodeEntities,
  decodeProviderText,
  htmlToText,
  JSON_LD_SCRIPT,
  scriptBodies,
} from "../_shared/scrape/html.ts";
import { medicalDiagnosisTestsIncluded } from "../_shared/scrape/biomarkerParsers.ts";
import { readMarkerEntries } from "../_shared/scrape/normaliseBiomarkers.ts";
import { checkMhcSyncSecret, syncRefusal } from "../_shared/mhc-auth.ts";
import { resultTimeColumns } from "../_shared/scrape/parseTurnaround.ts";
import { statedTime, timeWords } from "../_shared/scrape/result-time.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";

/** No page is requested after this, so the run always gets to its log. */
const TIME_BUDGET_MS = 100_000;
const FOLLOWED =
  "The provider moved this test to a new address. We followed it.";
/** New product pages read in one run. */
const MAX_NEW_PAGES = 5;
/** Unlisted products named in the run log. The count beside them is exact. */
const MAX_NAMED = 50;

const PROVIDERS: Record<
  string,
  {
    sitemaps: string[];
    urlMatch: RegExp;
    urlExclude: RegExp;
    /** The part of the shop whose new products are added without asking. */
    addFrom: RegExp;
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
    // We list its profiles, all of them, and 11 of its 720 single tests, most
    // of which are one allergen or one marker (sitemaps read on 31/12/2026).
    // So a new profile is added and a single test is left for a person.
    addFrom: /\/exam\/profiles\//i,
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

// The site prints one company description on every page ("Medical Diagnosis is
// a private clinical pathology laboratory..."). It is real text about the
// provider and says nothing about a test, so it is never a description.
const GENERIC_COMPANY_BOILERPLATE = /private clinical pathology laboratory/i;
/** Shorter than this is a label or a repeated title, not a description. */
const DESCRIPTION_MIN_LENGTH = 40;

const isDescription = (text: string | null): text is string =>
  text !== null &&
  text.length >= DESCRIPTION_MIN_LENGTH &&
  !GENERIC_COMPANY_BOILERPLATE.test(text);

function decodeAttr(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/**
 * The page's og:description: the provider's own copy for this product. The
 * tag is encoded twice ("&amp;#038;"), which descriptionFromText reads.
 */
function extractOgDescription(html: string): string | null {
  const m = html.match(/property="og:description"\s+content="([^"]+)"/i);
  const text = m ? descriptionFromText(m[1], { keepLines: true }) : null;
  return isDescription(text) ? text : null;
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** The description of the page's own product record (schema.org Product). */
function extractProductRecordDescription(html: string): string | null {
  for (const script of scriptBodies(html, JSON_LD_SCRIPT)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(script);
    } catch {
      continue;
    }
    const tops = Array.isArray(parsed) ? parsed : [parsed];
    for (const top of tops) {
      if (!isObject(top)) continue;
      const graph = Array.isArray(top["@graph"]) ? top["@graph"] : [];
      for (const node of [top, ...graph]) {
        if (!isObject(node)) continue;
        const types = Array.isArray(node["@type"])
          ? node["@type"]
          : [node["@type"]];
        if (!types.includes("Product")) continue;
        const raw = node["description"];
        const text = typeof raw === "string" ? descriptionFromHtml(raw) : null;
        if (isDescription(text)) return text;
      }
    }
  }
  return null;
}

function extractOgImage(html: string): string | null {
  const m = html.match(/property="og:image"\s+content="(https:\/\/[^"]+)"/i);
  return m ? decodeAttr(m[1]) : null;
}

/**
 * The product's own description, or null. Only two places count: the page's
 * og:description and its product record. The text between the title and the
 * price was read here until 31/12/2026: on a page with neither it is the
 * site's menu, which is what Stool Culture / Bacteria PCR stored.
 */
export function medicalDiagnosisDescription(html: string): string | null {
  return extractOgDescription(html) ?? extractProductRecordDescription(html);
}

/** The page's price row, up to the next heading. */
function priceRow(html: string): string | null {
  const pIdx = html.search(/Price:/i);
  if (pIdx < 0) return null;
  return (
    html
      .slice(pIdx)
      .split(/Sample Requirements|Turnaround Time|Tests Included/i)[0] ?? ""
  );
}

/** The one amount a fragment of the price row prints, in pounds. */
function amountIn(fragment: string): number | null {
  const amount = fragment.match(
    /<span\b[^>]*class=["'][^"']*\bwoocommerce-Price-amount\b[^"']*["'][^>]*>([\s\S]*?)<\/bdi>\s*<\/span>/i,
  );
  if (!amount) return null;
  const match = htmlToText(amount[1] ?? "").match(
    /^£\s*([\d,]+(?:\.\d{1,2})?)$/,
  );
  const price = match ? Number(match[1]?.replace(/,/g, "")) : NaN;
  return Number.isFinite(price) && price > 0 ? price : null;
}

export function medicalDiagnosisPrice(html: string): number | null {
  const section = priceRow(html);
  if (section === null) return null;
  // A sale prints <del>old price</del> <ins>new price</ins>.
  const sale = section.match(/<ins\b[^>]*>([\s\S]*?)<\/ins>/i);
  return amountIn(sale?.[1] ?? section);
}

/**
 * The struck-through price of a sale, from the same row: the amount inside
 * <del>. Null when the row strikes none through, which is every page that
 * is not on sale.
 */
export function medicalDiagnosisWasPrice(html: string): number | null {
  const struck = priceRow(html)?.match(/<del\b[^>]*>([\s\S]*?)<\/del>/i);
  return struck ? amountIn(struck[1] ?? "") : null;
}

/**
 * True when the page has its price row and the row is empty: no amount and no
 * way to buy. The provider still shows the test and is not selling it, as with
 * Sputum and Lupus Anticoagulant on 31/12/2026.
 */
export function medicalDiagnosisUnpriced(html: string): boolean {
  const row = /Price:([\s\S]*?)Sample Requirements/i.exec(html)?.[1];
  // The row ends inside the next heading's tag, which htmlToText drops.
  return row !== undefined && htmlToText(row).trim() === "";
}

/** "/exam/profiles/thyroid-health-profiles/x/" is filed under thyroid health. */
export function medicalDiagnosisSection(url: string): ShopSection[] {
  const slug = /\/exam\/[^/]+\/([^/]+)\/[^/]+/i.exec(url)?.[1]?.toLowerCase();
  const key = slug?.replace(/-profiles$/, "");
  if (!key) return [];
  const label = key.replace(/-/g, " ");
  return [{ key, label: label.charAt(0).toUpperCase() + label.slice(1) }];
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

/**
 * What the page's "Tests Included" names. An allergy profile lists "40
 * Individual Allergens" or says so in its name: that is a number the provider
 * states, never a biomarker.
 */
export function medicalDiagnosisMarkers(
  html: string,
  name: string | null,
): PublishedMarkers {
  const { names, stated } = readMarkerEntries(
    medicalDiagnosisTestsIncluded(html),
  );
  const named = /\b(\d{1,4})\s+individual\s+allergens\b/i.exec(name ?? "")?.[1];
  return {
    list: names.length > 0 ? names : null,
    count: stated ?? (named ? Number(named) : null),
    reason: "the page does not itemise what is measured",
  };
}

/**
 * The page's "Turnaround Time" in the page's own unit: days as days, working
 * days as working days, and the short forms "4 h" and "5 d". Null when the
 * page states none.
 */
export function medicalDiagnosisResultTime(html: string): string | null {
  const at = html.search(/Turnaround Time/i);
  if (at < 0) return null;
  const value =
    stripTags(html.slice(at, at + 400))
      .replace(/Turnaround Time:?/i, "")
      .split(/Special Instructions|Status:|Tests Included|Sample/i)[0]
      ?.trim() ?? "";
  if (/\bsame[ -]day\b/i.test(value)) return "Same-day results";
  if (/\bnext[ -]day\b/i.test(value)) return "Next day results";
  const time = statedTime(value);
  return time ? `Results in ${timeWords(time)}` : null;
}

/**
 * The fee a page adds for taking blood ("Phlebotomy service fee: £24."), or
 * null. The site prints it in a notice of its own under the product, and the
 * pages of its premium report profiles carry none (saved 28/12/2026).
 */
export function medicalDiagnosisDrawFee(html: string): number | null {
  const fee = /Phlebotomy service fee:?\s*£\s*(\d+(?:\.\d{1,2})?)/i.exec(
    stripTags(html),
  )?.[1];
  return fee === undefined ? null : Number(fee);
}

/** The site's words for a sample, as we store them. It writes "Faeces". */
const SAMPLES: ReadonlyArray<[RegExp, string]> = [
  [/blood/i, "Blood"],
  [/urine/i, "Urine"],
  [/stool|faeces|faecal/i, "Stool"],
  [/saliva/i, "Saliva"],
  [/swab/i, "Swab"],
  [/semen/i, "Semen"],
];

/**
 * The sample the page asks for. Its "Sample Requirements" field holds pictures
 * named "Blood Sample" or "Faeces Sample" and no text. A test that needs blood
 * among other samples is a blood test. Of other samples the first one counts.
 */
export function medicalDiagnosisSample(html: string): string | null {
  const at = html.search(/Sample Requirements/i);
  if (at < 0) return null;
  const field =
    html
      .slice(at, at + 8000)
      .split(/Turnaround Time|Special Instructions|Tests Included/i)[0] ?? "";
  const named = [
    ...field.matchAll(/\b(?:title|alt)=["']([^"']{1,40}) Sample["']/gi),
  ].map((match) => match[1] ?? "");
  const words = named.length > 0 ? named : [stripTags(field)];
  if (words.some((word) => /blood/i.test(word))) return "Blood";
  for (const word of words) {
    const known = SAMPLES.find(([pattern]) => pattern.test(word));
    if (known) return known[1];
  }
  // A picture we have no word for, such as "Skin Sample", is the site's word.
  const [own] = named;
  return own && /^[a-z]+$/i.test(own) ? own : null;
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
  const wasPrice = medicalDiagnosisWasPrice(html);
  const turnaround = medicalDiagnosisResultTime(html);
  const sample = medicalDiagnosisSample(html);
  // Read the provider's own "Tests Included" element whole. The previous
  // version searched a 6,000-character window after the first
  // case-insensitive "tests included", which on long pages is page furniture.
  const markers = medicalDiagnosisMarkers(html, name);
  const descriptionScraped = medicalDiagnosisDescription(html);
  const imageUrl = extractOgImage(html);
  return {
    imageUrl,
    name,
    price,
    wasPrice,
    turnaround,
    drawFee: medicalDiagnosisDrawFee(html),
    sample,
    markers,
    descriptionScraped,
  };
}

async function getUrls(
  cfg: { sitemaps: string[]; urlMatch: RegExp; urlExclude: RegExp },
  fetchPage: ReturnType<typeof pageReader>,
): Promise<{ urls: string[]; fetchFailures: number; sitemapsTried: number }> {
  const urls: string[] = [];
  let fetchFailures = 0;
  for (const sm of cfg.sitemaps) {
    const sitemap = await fetchPage(sm);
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

const FUNCTION_NAME = "mhc-page-scrape";
const STORED_COLUMNS = [
  "id",
  "test_name",
  "is_active",
  "biomarker_count",
  "biomarker_count_qualifier",
  "biomarkers_list",
  "image_url",
  "url_verified",
  ...REFRESHED_COLUMNS,
].join(", ");

Deno.serve(
  withInvocationLog(FUNCTION_NAME, async (req) => {
    const u = new URL(req.url);
    const databaseUrl = Deno.env.get("SUPABASE_URL");
    const databaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!databaseUrl || !databaseKey)
      return new Response("service unavailable", { status: 503 });
    const supabase = createClient(databaseUrl, databaseKey);
    const auth = await checkMhcSyncSecret(req, supabase, FUNCTION_NAME);
    const refused = syncRefusal(auth);
    if (refused) return refused;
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
    const outcome = new RunOutcome();
    const fetchPage = pageReader(SYNC_USER_AGENT);
    // Biomarker list differences are for review, not failures (review-items.ts).
    const review = new ReviewItems();
    const { data: rows, error: rowsError } = await supabase
      .from("provider_tests")
      .select(STORED_COLUMNS)
      .eq("provider_id", providerId)
      .limit(CATALOGUE_LIMIT);
    if (rowsError) outcome.noSource("the stored catalogue could not be read");
    type CatalogueRow = {
      id: string;
      test_name: string;
      biomarker_count: number | null;
      biomarkers_list: string[] | null;
      image_url: string | null;
      url: string | null;
      price: number | null;
      is_active: boolean;
      in_stock?: boolean | null;
    } & Record<string, unknown>;
    const catalogue = (rows ?? []) as unknown as CatalogueRow[];
    const cut = catalogue.length >= CATALOGUE_LIMIT;
    if (cut) outcome.problem({ message: CATALOGUE_CUT });
    const active = catalogue.filter((row) => row.is_active !== false);
    const switchedOff = catalogue.filter((row) => row.is_active === false);
    // An address many stored tests share is the site's picture, not a test's.
    const siteWidePictures = sharedPictures(
      catalogue.map((row) => row.image_url),
    );
    // A person's decision always wins: only a test a job switched off may come
    // back, however long ago that was (listing-rules.ts).
    const retired = await readRetired(
      supabase,
      providerId,
      switchedOff.map((row) => row.id),
    );
    if (retired === null)
      outcome.problem({
        message:
          "the change log could not be read, so no test was added or brought back",
      });
    const hidden = switchedOff.filter((row) => retired?.has(row.id));
    const writer: ListingWriter = {
      db: supabase,
      providerId,
      changedBy: FUNCTION_NAME,
      userAgent: SYNC_USER_AGENT,
    };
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
    // A test a person switched off stays off. Its page is read only while the
    // sitemap lists it, to say when the provider sells it again.
    const heldOff = new Map<string, CatalogueRow>();
    for (const r of switchedOff) {
      const path = normalisedProductPath(r.url);
      if (path && path !== "/" && !byPath.has(path)) heldOff.set(path, r);
    }
    const {
      urls: sitemapUrls,
      fetchFailures,
      sitemapsTried,
    } = await getUrls(cfg, fetchPage);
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
    const pathOf = (url: string) => normalisedProductPath(url) ?? "";
    const matchedUrls = sitemapUrls.filter(
      (url) =>
        byPath.has(pathOf(url)) ||
        heldOff.has(pathOf(url)) ||
        movedKeys.has(slugKey(url)),
    );
    const matchedSet = new Set(matchedUrls);
    const unlisted = sitemapUrls.filter((url) => !matchedSet.has(url));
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
            db_active: active.length,
            unlisted_products: unlisted.length,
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
    /** Read, and found exactly as stored. */
    const unchanged: string[] = [];
    const removals = new Removals<CatalogueRow>();
    /** Every write waits until the batch's prices are known to be right. */
    const prices = new HeldPrices();
    const renamed: Rename[] = [];
    const added: Array<{ test_name: string; url: string; price: number }> = [];
    const notAdded: Array<{ url: string; title: string; reason: string }> = [];
    let written = 0,
      relisted = 0,
      matched = 0,
      outOfStock = 0,
      nameSkips = 0,
      reached = 0,
      /** Listed tests whose page gives no description of the product. */
      undescribed = 0,
      /** Stored pictures that were the site's logo or default image. */
      picturesRemoved = 0;
    const deadline = Date.now() + TIME_BUDGET_MS;
    for (const asked of slice) {
      if (Date.now() >= deadline) break;
      reached++;
      let url = asked;
      const stored = byPath.get(pathOf(url));
      const off = stored ? undefined : heldOff.get(pathOf(url));
      const about = {
        url,
        ...(stored ? { test_id: stored.id, test_name: stored.test_name } : {}),
      };
      /** A listed test whose list this run could not compare, and why. */
      const notCompared = (reason: string) => {
        if (stored?.is_active) check.notCompared(stored, reason);
      };
      const page = await fetchPage(url);
      if (isGone(page.status)) {
        // Only a listed test that is gone counts towards "too many are gone".
        if (stored?.is_active) outcome.gone();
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
        // A test that is switched off anyway says nothing about the others.
        if (off) continue;
        outcome.unread({ url, message: unreadReason(page.status) });
        notCompared(unreadReason(page.status));
        continue;
      }
      const html = page.text;
      const p = parsePage(html);
      const soldOut = medicalDiagnosisOutOfStock(html);
      const held = stored ?? off;
      if (
        held &&
        pathOf(page.finalUrl) !== pathOf(url) &&
        medicalDiagnosisProductPage(html, page.finalUrl)
      ) {
        // The address now opens another product. It is the same test only when
        // the name is the same in full. The shop can send an address it no
        // longer has to the nearest one it does: that is another test's price.
        // A page that is no product, such as the home page, is unread below.
        if (
          sameNameKey(decodeProviderText(p.name ?? "")) !==
          sameNameKey(held.test_name)
        ) {
          if (!stored?.is_active) continue;
          outcome.gone();
          notCompared("the address now opens another product");
          review.add({
            kind: "listing",
            message: `The provider's address for this test now opens another product. ${HIDDEN_LATER}`,
            ...about,
          });
          continue;
        }
        url = page.finalUrl;
        if (stored) {
          // Its new address may be in this batch too: one page is enough.
          moved.delete(sameNameKey(held.test_name));
          review.add({ kind: "listing", message: FOLLOWED, ...about, url });
        }
      }
      if (off) {
        if (
          !soldOut &&
          p.price !== null &&
          medicalDiagnosisProductPage(html, page.finalUrl)
        )
          review.add({
            kind: "listing",
            message:
              "On sale at the provider, but switched off here by a person. It stays off.",
            url,
            test_id: off.id,
            test_name: off.test_name,
          });
        continue;
      }
      if (soldOut && stored?.is_active !== false) {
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
              outcome.problem({
                url,
                message: "sold out, and that could not be stored",
              });
          }
          continue;
        }
        if (
          stored &&
          medicalDiagnosisProductPage(html, page.finalUrl) &&
          medicalDiagnosisUnpriced(html)
        ) {
          if (stored.is_active) {
            outcome.unpriced();
            notCompared("the page shows no price");
            review.add({ kind: "listing", message: NO_PRICE, ...about });
          } else outcome.read();
          continue;
        }
        outcome.unread({ url, message: "the price could not be read" });
        notCompared("the price could not be read");
        continue;
      }
      if (!p.name || p.name.includes("[PARAM]")) {
        nameSkips++;
        outcome.unread({ url, message: "no test name on the page" });
        notCompared("no test name on the page");
        continue;
      }
      outcome.read();
      const name = sameNameKey(decodeProviderText(p.name));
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
          message: FOLLOWED,
          url,
          test_id: row.id,
          test_name: row.test_name,
        });
      }
      matched++;
      const { price } = p;
      const title = decodeProviderText(p.name);
      const write = async (): Promise<void> => {
        if (results.length < 8)
          results.push({
            url,
            db_name: row.test_name,
            price: p.price,
            biomarkers: p.markers.list?.length ?? 0,
            turnaround: p.turnaround,
            sample: p.sample,
            sample_bios: p.markers.list?.slice(0, 6) ?? [],
            has_description: !!p.descriptionScraped,
          });
        const compared = check.compare(row, p.markers);
        if (!p.descriptionScraped) undescribed++;
        if (!dry) {
          const upd: Record<string, unknown> = {
            url,
            scrape_source_url: url,
            url_verified: true,
            last_validated_at: new Date().toISOString(),
            scraped_at: new Date().toISOString(),
          };
          if (p.price && p.price > 0) {
            // The database works the total out from the price and the fee rules.
            upd.price = p.price;
            upd.base_price = p.price;
            upd.price_not_stated = false;
            // The struck-through price of a sale, or empty: never an older one.
            Object.assign(upd, wasPriceColumns(p.price, p.wasPrice));
          }
          upd.in_stock = !soldOut;
          // Some pages publish no itemised list (e.g. Sputum, Stool Culture /
          // Bacteria PCR). Never invent names; flag it instead.
          if (storedMarkers(row.biomarkers_list).length === 0)
            upd.biomarkers_not_stated = true;
          Object.assign(upd, compared.columns);
          Object.assign(upd, resultTimeColumns(p.turnaround));
          if (p.sample) upd.sample_type = p.sample;
          // What the page adds for the blood draw, or empty when it states none:
          // the listing then says the fee is not stated.
          // A page that asks for another sample charges for no blood draw.
          const drawsBlood = /blood/i.test(p.sample ?? "");
          if (p.sample)
            upd.clinic_phlebotomy_cost = drawsBlood ? p.drawFee : null;
          // What the product's own text says about a clinician review, or null.
          upd.gp_review_included = clinicianReview(p.descriptionScraped);
          // A page with no picture of its own names the site's logo. A stored
          // one is removed, and the card shows its fallback.
          const picture = productPicture(p.imageUrl, siteWidePictures);
          const kept = productPicture(row.image_url, siteWidePictures);
          if (row.image_url && !kept) {
            upd.image_url = null;
            picturesRemoved++;
          }
          // The provider's og:image is often a dead link; store it only if it loads.
          if (picture && !kept) {
            try {
              const head = await fetch(picture, {
                method: "HEAD",
                headers: { "User-Agent": SYNC_USER_AGENT },
                signal: AbortSignal.timeout(10_000),
              });
              if (head.ok) upd.image_url = picture;
            } catch {
              // Unreachable image: leave image_url empty so the neutral fallback shows.
            }
          }
          // The product's own words, or empty: a stored description the page
          // no longer gives is removed.
          Object.assign(
            upd,
            descriptionColumns(p.descriptionScraped, new Date().toISOString()),
          );
          if (!row.is_active) {
            const result = await bringBackListing(writer, row, {
              ...upd,
              data_status: "partial",
            });
            if (result.back) {
              written++;
              relisted++;
              for (const message of result.problems)
                outcome.problem({ url, message });
            } else if (result.reason !== "held")
              outcome.problem({ url, message: "could not be brought back" });
            return;
          }
          // What the page no longer states is removed once the batch is read.
          const changes = removals.take(
            row,
            changedColumns(row, upd),
            p.sample && !drawsBlood ? ["blood draw fee"] : [],
          );
          if (changes) {
            const { data: updatedRows, error } = await supabase
              .from("provider_tests")
              .update(changes)
              .eq("id", row.id)
              .eq("is_active", true)
              .select("id");
            if (error)
              outcome.problem({
                url,
                message: refusedWrite(row.test_name, error),
              });
            else if (updatedRows?.length) written++;
            if (error || !updatedRows?.length) return;
          }
          const now = new Date().toISOString();
          const rename = await followRename(supabase, row, title, {
            review,
            outcome,
            url,
            stamps: { last_validated_at: now, scraped_at: now },
            dry,
          });
          if (rename) renamed.push(rename);
          if (changes) return;
          if (rename) written++;
          else unchanged.push(row.id);
        }
      };
      prices.take(row.price, price, {
        write,
        leave: (why) => {
          notCompared("the price on the page is in doubt");
          if (why)
            review.add({
              kind: "price",
              message: why,
              url,
              test_id: row.id,
              test_name: row.test_name,
            });
        },
      });
    }
    await prices.settle(outcome);
    const removed = await writeRemovals(removals, {
      db: supabase,
      outcome,
      review,
      dry,
    });
    /** Tests where a removal was the only change: written, and still stamped. */
    const onlyRemoved = removed.filter((id) => unchanged.includes(id)).length;
    written += onlyRemoved;
    const checkedAt = new Date().toISOString();
    const unmarked = await stampChecked(supabase, providerId, unchanged, {
      last_validated_at: checkedAt,
      scraped_at: checkedAt,
    });
    if (unmarked) outcome.problem({ message: unmarked });

    // Products on sale with no stored test. The last batch looks after them, so
    // one run in five reads a new page and names what is left.
    const lastBatch = batchIndex === batchCount - 1;
    const fresh = unlisted.filter((url) => cfg.addFrom.test(url));
    const canAdd =
      !rowsError &&
      !cut &&
      !prices.doubt &&
      retired !== null &&
      active.length > 0;
    for (const [index, url] of (lastBatch && canAdd ? fresh : []).entries()) {
      const skip = (title: string, reason: string) =>
        notAdded.push({ url, title, reason });
      if (index >= MAX_NEW_PAGES || Date.now() >= deadline) {
        skip("", "left for the next run");
        continue;
      }
      const page = await fetchPage(url);
      if (page.status !== 200) {
        skip("", unreadReason(page.status));
        continue;
      }
      const p = parsePage(page.text);
      const name = decodeProviderText(p.name ?? "").trim();
      if (!name || !medicalDiagnosisProductPage(page.text, page.finalUrl)) {
        skip(name, "the page is not a product page we can read");
        continue;
      }
      const notATest = notATestTitle(name);
      if (notATest) {
        skip(name, notATest);
        continue;
      }
      if (p.price === null) {
        skip(name, "no price on the page");
        continue;
      }
      const twin = catalogue.find(
        (row) =>
          sameNameKey(row.test_name) === sameNameKey(name) &&
          // A row without its own page was never a listing for this product.
          (row.is_active || pathOf(row.url ?? "").length > 1),
      );
      if (twin) {
        skip(name, "a stored test has this name at another address");
        review.add({
          kind: "listing",
          message: twin.is_active
            ? "The provider sells a product with the name of this test at another address."
            : "On sale at the provider at another address, but switched off here. It stays off.",
          url,
          test_id: twin.id,
          test_name: twin.test_name,
        });
        continue;
      }
      const waits = prices.refusesNew(p.price, catalogue);
      if (waits) {
        skip(name, waits);
        review.add({
          kind: "price",
          message: `Not added at £${p.price}: ${waits}.`,
          url,
          test_name: name,
        });
        continue;
      }
      const facts: ListingFacts = {
        name,
        handle: url.replace(/\/+$/, "").split("/").pop() ?? "",
        url,
        price: p.price,
        wasPrice: p.wasPrice,
        inStock: !medicalDiagnosisOutOfStock(page.text),
        // Every sample is given at its clinic.
        routes: { clinic: 0 },
        fee: null,
        sample: p.sample,
        turnaround: p.turnaround,
        description: p.descriptionScraped,
        markers: p.markers,
        measures: "biomarkers",
        reviewed: clinicianReview(p.descriptionScraped),
        sections: medicalDiagnosisSection(url),
        // Pages without a picture of their own name the provider's logo.
        imageUrl: productPicture(p.imageUrl, siteWidePictures),
      };
      const result = dry
        ? null
        : await addListing(writer, {
            ...newListing(providerId, facts, startedAt),
            // The page states no charge for the blood draw, and 0 would say it
            // is included. The database holds the provider's fee as a rule.
            clinic_phlebotomy_cost: /blood/i.test(p.sample ?? "")
              ? p.drawFee
              : null,
          });
      if (result && !result.added) {
        const reason =
          result.reason === "exists"
            ? "a listing with this name or address already exists"
            : result.reason === "excluded"
              ? "on the owner's exclusion list"
              : "the database refused it";
        skip(name, reason);
        if (result.reason === "failed")
          outcome.problem({ test: name, url, message: `not added: ${reason}` });
        continue;
      }
      added.push({ test_name: name, url, price: p.price });
      if (!result) continue;
      for (const message of result.problems)
        outcome.problem({ test: name, message });
      const about = { url, test_id: result.id, test_name: name };
      const gaps = notStated(facts);
      if (gaps.length > 0)
        review.add({
          kind: "listing",
          message: `Added. The provider's page does not state: ${gaps.join(", ")}.`,
          ...about,
        });
      if (!result.category)
        review.add({
          kind: "category",
          message:
            "Added without a category, because no rule matches the provider's section.",
          ...about,
        });
    }
    // One item for them all: 709 of them would push every other item out.
    const singles = unlisted.length - fresh.length;
    if (lastBatch && singles > 0)
      review.add({
        kind: "listing",
        message: `${singles} single tests on the provider's site are not listed here. The sync adds new profiles only.`,
      });
    if (reached < slice.length)
      outcome.unread({
        message: `${slice.length - reached} of ${slice.length} pages were not read in time`,
      });
    if (allUrls.length === 0 && !rowsError)
      outcome.noSource("no product page matches a listed test");
    // How many products on sale have no stored test, in every run's log.
    const unlistedMetadata = {
      unlisted_products: unlisted.length,
      unlisted_profiles: fresh.length,
      ...(lastBatch
        ? {
            unlisted_urls: [...fresh, ...unlisted]
              .slice(0, MAX_NAMED + fresh.length)
              .filter((url, index, all) => all.indexOf(url) === index)
              .slice(0, MAX_NAMED),
            added,
            not_added: notAdded.slice(0, MAX_NAMED),
          }
        : {}),
    };
    if (!dry) {
      // Logging must never block the answer.
      const { error: logError } = await supabase.from("scrape_runs").insert({
        provider_id: providerId,
        scraper_function: FUNCTION_NAME,
        started_at: startedAt,
        finished_at: new Date().toISOString(),
        status: outcome.status,
        tests_seen: matched + added.length,
        tests_new: added.length,
        tests_updated: written,
        tests_deactivated: 0,
        tests_unchanged: unchanged.length - onlyRemoved,
        errors: outcome.errors,
        metadata: {
          ...batchMetadata,
          matched_urls: allUrls.length,
          offset,
          limit,
          matched,
          relisted,
          ...unlistedMetadata,
          out_of_stock: outOfStock,
          without_description: undescribed,
          pictures_removed: picturesRemoved,
          renamed,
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
          ...unlistedMetadata,
          out_of_stock: outOfStock,
          without_description: undescribed,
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
