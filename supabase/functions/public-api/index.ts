import { allRows } from "../_shared/all-rows.ts";
// YourHealth Checkup — public comparison API (v1)
//
// Read-only JSON API over the api_v1_* views. Built for AI agents and any
// site that wants live UK private blood test and cancer screening prices.
// Described to agents by /.well-known/web-mcp.json and /llms.txt.
//
// Routes (".json" suffix and a leading "/v1" are both optional):
//   GET /                        API index
//   GET /tests                   search, filter and sort tests
//   GET /tests/{id}              one test
//   GET /providers               providers with their confirmed accreditation
//   GET /providers/{id}          one provider
//   GET /categories              categories with live tests
//   GET /biomarkers              biomarker directory
//   GET /compare/tests           compare a named test across providers
//   GET /compare/biomarker       compare one biomarker across every test and provider
//   GET /compare/biomarkers      find tests that cover several biomarkers at once
//   GET /.well-known/web-mcp.json   WebMCP manifest (copied to the site)
//   GET /.well-known/mcp.json       MCP server card (copied to the site)
//   POST /mcp                    MCP server (streamable HTTP, stateless, tools only)
//
// Design rules (from the YourHealth Checkup operating standards):
//   * No user data. Nothing personal is read or logged. A keyed hash
//     (HMAC-SHA-256) of the caller's IP is held for up to one hour in
//     api_rate_limits for rate limiting and then deleted. The raw IP is never
//     stored or logged.
//   * Default ordering is by price. Nothing is ranked by commission.
//   * Every response carries a timestamp, a disclaimer and known limitations.
//   * Links go straight to the provider's own page.

import { createClient } from "npm:@supabase/supabase-js@2.111.0";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import {
  ipRateKey,
  rateLimitAdd,
  rateLimitHit,
} from "../_shared/rate-limit.ts";

const API_VERSION = "1.0";
const SITE = "https://myhealthcheckup.co.uk";
const FN_BASE =
  "https://clvuioagsgfadynuvodj.supabase.co/functions/v1/public-api";

const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX_ENTRIES = 300;
const RATE_LIMIT_PER_MINUTE = 120;
const MAX_LIMIT = 100;
const DEFAULT_LIMIT = 25;

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

// ---------------------------------------------------------------------------
// Copy shown in every response
// ---------------------------------------------------------------------------

const DISCLAIMER =
  "Prices and test details come from each provider's own website and were checked at the time shown. " +
  "Prices change. Confirm the final price and what is included on the provider's page before you buy. " +
  "YourHealth Checkup compares tests. It is not a medical provider and does not give medical advice, diagnosis or treatment.";

const KNOWN_LIMITATIONS = [
  "total_expected_cost_gbp is our all-in figure. For clinic-only tests it adds the collection fee the provider publishes (see total_includes_collection_fee). Where a provider offers a choice of collection routes, each route's fee is listed separately and not added. Optional extras are not included.",
  "When collection_fee_type is self_arranged or varies, the total leaves out the blood draw you need: add collection_fee_gbp, the provider's lowest fee for one, or say that the fee is not stated when it is null. Cheapest picks count that fee.",
  "Add-on tests (is_addon: true) are bought with a base test, not on their own.",
  "Biomarkers are matched to our library by exact name, synonym, abbreviation or the text in and before brackets. No fuzzy matching. Some tests have no biomarker list, or none we could match yet, so the biomarker tools do not see them. The index reports how many.",
  "price_check_stale: true means the price has not been re-checked against the provider's page for 7 days or more. Stale prices are listed but never picked as the cheapest option.",
  "accreditation.schemes lists only what our record confirms for a provider (UKAS, CQC, ISO 15189), with its register reference and the date checked. An empty list means we hold no confirmed entry, not that the provider has none.",
  "in_stock: false means the provider showed the test as sold out when we last checked. null means we do not know. A sold-out test is never picked as the cheapest option while another is on sale.",
  "count_qualifier is the word the provider puts before its biomarker count: up to, over or at least. null means it states the number alone. count_unit says what the number counts: biomarkers, allergens, conditions, cancers, foods, or foods_and_drinks. For a food test the number is in food_count.",
  "clinical_review_stated: true means the provider's page says a clinician reviews the results, false that it says there is no review, null that it says neither. Do not read null as no review. The same holds for home_kit_available, clinic_visit_available and provider_url_verified: null means not stated or not checked.",
  "panel_label is set when a test's list names a panel that the provider has not itemised, such as a full blood count. The count then counts the lines of the list, not the biomarkers, so quote panel_label in place of the number.",
];

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;

interface ApiResult {
  status: number;
  body: Row;
}

class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public extra: Row = {},
  ) {
    super(message);
  }
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const TEST_COLUMNS =
  "id, provider_id, provider_name, test_name, category, is_addon, price_gbp, total_expected_cost_gbp, total_includes_collection_fee, " +
  "collection_method, collection_fee_type, collection_fee_gbp, home_phlebotomy_cost_gbp, clinic_phlebotomy_cost_gbp, " +
  "clinical_review_type, clinical_review_fee_gbp, sample_type, home_kit_available, clinic_visit_available, " +
  "location_options, turnaround_days, turnaround_text, biomarker_count, biomarkers, gender_specific, " +
  "provider_url, provider_url_verified, last_checked_at, price_check_stale, in_stock, " +
  "biomarker_count_qualifier, measurement_type, food_count, panel_label, clinical_review_stated";

const OFFER_COLUMNS =
  "biomarker_id, test_id, provider_id, provider_name, test_name, is_addon, price_gbp, total_expected_cost_gbp, " +
  "biomarker_count, sample_type, home_kit_available, clinic_visit_available, turnaround_days, turnaround_text, " +
  "provider_url, last_checked_at, price_check_stale, in_stock, " +
  "biomarker_count_qualifier, measurement_type, food_count, collection_fee_type, collection_fee_gbp, panel_label";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/** Free-text search input: letters, digits, spaces and a few safe symbols only. */
function cleanText(v: string | null, max = 80): string | null {
  if (!v) return null;
  const s = v
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N} \-'.:/+]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
  return s.length >= 2 ? s : null;
}

/** Slug input for ids and categories. */
function cleanSlug(v: string | null): string | null {
  if (!v) return null;
  const s = v
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]/g, "")
    .slice(0, 60);
  return s || null;
}

function intParam(
  v: string | null,
  def: number,
  min: number,
  max: number,
): number {
  const n = v === null ? NaN : parseInt(v, 10);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}

function boolParam(v: string | null, def: boolean): boolean {
  if (v === null) return def;
  return ["1", "true", "yes"].includes(v.toLowerCase());
}

function normalise(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/%/g, " percent ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** 0 for a test on sale at a price checked in the last 7 days, then stale prices, then tests that are sold out. */
function buyRank(r: { price_check_stale?: unknown; in_stock?: unknown }) {
  return (
    (r.in_stock === false ? 2 : 0) + (r.price_check_stale === true ? 1 : 0)
  );
}

/**
 * What a test costs with the blood taken. The total leaves the draw out when
 * the buyer arranges it, so the provider's lowest fee is added. A draw with no
 * stated fee comes after every known cost.
 */
function costWithDraw(r: Row): number {
  const total = num(r.total_expected_cost_gbp);
  const type = r.collection_fee_type;
  if (total === null || type === "varies") return Number.MAX_VALUE;
  if (type !== "self_arranged") return total;
  const draw = num(r.collection_fee_gbp);
  return draw ? total + draw : Number.MAX_VALUE;
}

/** The cheapest one a person can buy now. A stale price or a sold-out test only when nothing else exists. */
function pickCheapest<T extends Row>(rows: T[]): T | null {
  return (
    [...rows].sort(
      (a, b) =>
        buyRank(a) - buyRank(b) ||
        costWithDraw(a) - costWithDraw(b) ||
        byCost(a, b),
    )[0] ?? null
  );
}

/** true, false, or null when the row does not say. Null is never a "no". */
function stated(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

/** What a bare biomarker count leaves out, in the provider's own terms. */
function countDetail(r: Row) {
  return {
    count_qualifier: r.biomarker_count_qualifier ?? null,
    count_unit: r.measurement_type ?? null,
    food_count: num(r.food_count),
    panel_label: r.panel_label ?? null,
  };
}

/** Rows from untyped view queries. */
function asRows(data: unknown): Row[] {
  return Array.isArray(data) ? (data as Row[]) : [];
}

function escapeLike(s: string): string {
  return s.replace(/[%_\\]/g, (m) => `\\${m}`);
}

// ---------------------------------------------------------------------------
// Shaping rows into the public contract
// ---------------------------------------------------------------------------

function shapeTest(r: Row) {
  const listed = Array.isArray(r.biomarkers)
    ? (r.biomarkers as unknown[]).map(String)
    : [];
  return {
    id: r.id,
    name: r.test_name,
    provider: { id: r.provider_id, name: r.provider_name },
    category: r.category ?? null,
    is_addon: r.is_addon === true,
    in_stock: stated(r.in_stock),
    price: {
      price_gbp: num(r.price_gbp),
      total_expected_cost_gbp: num(r.total_expected_cost_gbp),
      total_includes_collection_fee: r.total_includes_collection_fee === true,
      collection_method: r.collection_method ?? null,
      collection_fee_type: r.collection_fee_type ?? null,
      collection_fee_gbp: num(r.collection_fee_gbp),
      home_phlebotomy_cost_gbp: num(r.home_phlebotomy_cost_gbp),
      clinic_phlebotomy_cost_gbp: num(r.clinic_phlebotomy_cost_gbp),
      // The page's own "no review" wins over an older record that says yes, as
      // it does on the test page (src/lib/clinical-review.ts).
      clinical_review_type:
        r.clinical_review_stated === false
          ? "not_included"
          : (r.clinical_review_type ?? null),
      clinical_review_stated: stated(r.clinical_review_stated),
      clinical_review_fee_gbp: num(r.clinical_review_fee_gbp),
    },
    sample: {
      type: r.sample_type ?? null,
      home_kit_available: stated(r.home_kit_available),
      clinic_visit_available: stated(r.clinic_visit_available),
      location_options: Array.isArray(r.location_options)
        ? r.location_options
        : [],
    },
    turnaround: {
      days: r.turnaround_days ?? null,
      text: r.turnaround_text ?? null,
    },
    biomarkers: {
      // The provider's number, never the length of the list we hold.
      count: r.biomarker_count ?? null,
      ...countDetail(r),
      listed,
    },
    gender_specific: r.gender_specific ?? null,
    provider_url: r.provider_url ?? null,
    provider_url_verified: stated(r.provider_url_verified),
    last_checked_at: r.last_checked_at ?? null,
    price_check_stale: r.price_check_stale === true,
  };
}

function shapeOffer(r: Row) {
  return {
    test_id: r.test_id,
    test_name: r.test_name,
    provider: { id: r.provider_id, name: r.provider_name },
    is_addon: r.is_addon === true,
    in_stock: stated(r.in_stock),
    price_gbp: num(r.price_gbp),
    total_expected_cost_gbp: num(r.total_expected_cost_gbp),
    collection_fee_type: r.collection_fee_type ?? null,
    collection_fee_gbp: num(r.collection_fee_gbp),
    biomarkers_in_test: r.biomarker_count ?? null,
    ...countDetail(r),
    sample_type: r.sample_type ?? null,
    home_kit_available: stated(r.home_kit_available),
    clinic_visit_available: stated(r.clinic_visit_available),
    turnaround: {
      days: r.turnaround_days ?? null,
      text: r.turnaround_text ?? null,
    },
    provider_url: r.provider_url ?? null,
    last_checked_at: r.last_checked_at ?? null,
    price_check_stale: r.price_check_stale === true,
  };
}

const SCHEMES: Record<string, string> = {
  ukas: "UKAS",
  cqc: "CQC",
  iso15189: "ISO 15189",
};

/** One confirmed entry of the accreditation record, field by field. */
function shapeScheme(v: unknown) {
  const r = (v ?? {}) as Row;
  return {
    scheme: SCHEMES[String(r.scheme)] ?? null,
    holder: r.holder_name ?? null,
    holder_is_partner: r.holder_is_partner ?? null,
    reference: r.reference ?? null,
    register_url: r.register_url ?? null,
    evidence_url: r.evidence_url ?? null,
    scope: r.scope ?? null,
    checked_on: r.checked_on ?? null,
  };
}

function shapeProvider(r: Row) {
  return {
    id: r.id,
    name: r.name,
    website_url: r.website_url ?? null,
    legal_name: r.legal_name ?? null,
    companies_house_number: r.companies_house_number ?? null,
    accreditation: {
      schemes: Array.isArray(r.accreditations)
        ? r.accreditations.map(shapeScheme)
        : [],
      checked_on: r.accreditation_checked_on ?? null,
      source:
        "Our record of each provider's accreditation. Only confirmed entries are listed. An empty list means we hold none, not that the provider has none.",
    },
    tests: {
      standalone_count: r.test_count ?? 0,
      addon_count: r.addon_count ?? 0,
      total_expected_cost_range_gbp: [
        num(r.min_total_expected_cost_gbp),
        num(r.max_total_expected_cost_gbp),
      ],
    },
    offers_home_kits: stated(r.offers_home_kits),
    offers_clinic_visits: stated(r.offers_clinic_visits),
    prices_last_checked_at: r.prices_last_checked_at ?? null,
  };
}

function byCost(a: Row, b: Row): number {
  const x = num(a.total_expected_cost_gbp) ?? Number.MAX_VALUE;
  const y = num(b.total_expected_cost_gbp) ?? Number.MAX_VALUE;
  return (
    x - y || String(a.test_name ?? "").localeCompare(String(b.test_name ?? ""))
  );
}

// ---------------------------------------------------------------------------
// Shared lookups (cached in memory)
// ---------------------------------------------------------------------------

let freshness: { value: string | null; expires: number } = {
  value: null,
  expires: 0,
};

async function dataLastCheckedAt(): Promise<string | null> {
  if (Date.now() < freshness.expires) return freshness.value;
  const { data, error } = await supabase
    .from("api_v1_tests")
    .select("last_checked_at")
    .not("last_checked_at", "is", null)
    .order("last_checked_at", { ascending: false })
    .limit(1);
  if (error) throw error;
  freshness = {
    value: (data?.[0]?.last_checked_at as string) ?? null,
    expires: Date.now() + CACHE_TTL_MS,
  };
  return freshness.value;
}

interface BiomarkerEntry {
  id: string;
  name: string;
  abbreviation: string | null;
  synonyms: string[];
  category: string | null;
  provider_count: number;
  test_count: number;
  cheapest_standalone_test_gbp: number | null;
  keys: string[];
}

let biomarkerIndex: { value: BiomarkerEntry[]; expires: number } = {
  value: [],
  expires: 0,
};

async function biomarkers(): Promise<BiomarkerEntry[]> {
  if (Date.now() < biomarkerIndex.expires && biomarkerIndex.value.length)
    return biomarkerIndex.value;
  const rows = await allRows<Row>((from, to) =>
    supabase
      .from("api_v1_biomarkers")
      .select(
        "id, name, abbreviation, synonyms, category, provider_count, test_count, cheapest_standalone_test_gbp",
      )
      .order("id")
      .range(from, to),
  );
  const value = rows.map((r) => {
    const synonyms = Array.isArray(r.synonyms)
      ? (r.synonyms as unknown[]).map(String)
      : [];
    const keys = [
      String(r.name),
      ...(r.abbreviation ? [String(r.abbreviation)] : []),
      ...synonyms,
    ]
      .map(normalise)
      .filter(Boolean);
    return {
      id: String(r.id),
      name: String(r.name),
      abbreviation: (r.abbreviation as string) ?? null,
      synonyms,
      category: (r.category as string) ?? null,
      provider_count: Number(r.provider_count ?? 0),
      test_count: Number(r.test_count ?? 0),
      cheapest_standalone_test_gbp: num(r.cheapest_standalone_test_gbp),
      keys: [...new Set(keys)],
    };
  });
  biomarkerIndex = { value, expires: Date.now() + CACHE_TTL_MS };
  return value;
}

function publicBiomarker(b: BiomarkerEntry) {
  return {
    id: b.id,
    name: b.name,
    abbreviation: b.abbreviation,
    synonyms: b.synonyms,
    category: b.category,
    provider_count: b.provider_count,
    test_count: b.test_count,
    cheapest_standalone_test_gbp: b.cheapest_standalone_test_gbp,
  };
}

type Resolution =
  | {
      kind: "match";
      biomarker: BiomarkerEntry;
      alternatives?: BiomarkerEntry[];
    }
  | { kind: "ambiguous"; candidates: BiomarkerEntry[] }
  | { kind: "none"; suggestions: BiomarkerEntry[] };

/**
 * Exact match on name, abbreviation or synonym first (also ignoring spaces, so
 * "ca125" finds "CA-125"); then a single partial match. When several
 * biomarkers share an exact key, the one offered by the most providers wins,
 * the rest come back as alternatives, and a true tie is reported as ambiguous.
 * Biomarkers whose names contain the query as a whole word (for example
 * "HDL %" or "Non-HDL Cholesterol" for "hdl") are also returned as
 * alternatives, so a caller can see what it did not get.
 */
async function resolveBiomarker(input: string): Promise<Resolution> {
  const all = await biomarkers();
  if (UUID_RE.test(input)) {
    const hit = all.find((b) => b.id === input.toLowerCase());
    return hit
      ? { kind: "match", biomarker: hit }
      : { kind: "none", suggestions: [] };
  }
  const q = normalise(input);
  if (!q) return { kind: "none", suggestions: [] };
  const qc = q.replace(/ /g, "");
  const rank = (a: BiomarkerEntry, b: BiomarkerEntry) =>
    b.provider_count - a.provider_count || b.test_count - a.test_count;

  let exact = all.filter((b) => b.keys.includes(q));
  if (!exact.length && qc.length >= 3)
    exact = all.filter((b) => b.keys.some((k) => k.replace(/ /g, "") === qc));

  if (exact.length) {
    const ranked = [...exact].sort(rank);
    if (
      ranked.length > 1 &&
      ranked[0].provider_count === ranked[1].provider_count &&
      ranked[0].test_count === ranked[1].test_count
    ) {
      return { kind: "ambiguous", candidates: ranked.slice(0, 10) };
    }
    const chosen = ranked[0];
    const wordRe = new RegExp(
      `(^| )${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`,
    );
    const related = all
      .filter(
        (b) =>
          b !== chosen &&
          !ranked.includes(b) &&
          b.keys.some((k) => wordRe.test(k)),
      )
      .sort(rank);
    return {
      kind: "match",
      biomarker: chosen,
      alternatives: [...ranked.slice(1), ...related].slice(0, 8),
    };
  }

  const words = q.split(" ");
  const partial = all
    .filter((b) => b.keys.some((k) => words.every((w) => k.includes(w))))
    .sort(rank);
  if (partial.length === 1) return { kind: "match", biomarker: partial[0] };
  if (partial.length > 1)
    return { kind: "ambiguous", candidates: partial.slice(0, 10) };

  const loose = all
    .filter((b) =>
      b.keys.some(
        (k) =>
          words.some((w) => w.length >= 3 && k.includes(w)) ||
          (qc.length >= 3 && k.replace(/ /g, "").includes(qc)),
      ),
    )
    .sort(rank)
    .slice(0, 10);
  return { kind: "none", suggestions: loose };
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

async function handleIndex(): Promise<ApiResult> {
  const [cov, providers, bms] = await Promise.all([
    supabase.from("api_v1_coverage").select("*").maybeSingle(),
    supabase
      .from("api_v1_providers")
      .select("id", { count: "exact", head: true }),
    biomarkers(),
  ]);
  if (cov.error) throw cov.error;
  const c = (cov.data ?? {}) as Row;
  return {
    status: 200,
    body: {
      name: "YourHealth Checkup public comparison API",
      description:
        "Live prices, biomarkers, sample methods and turnaround times for UK private blood tests and cancer screening, compared across providers.",
      documentation: `${SITE}/llms.txt`,
      webmcp_manifest: `${FN_BASE}/.well-known/web-mcp.json`,
      mcp_endpoint: `${FN_BASE}/mcp`,
      coverage: {
        standalone_tests: c.standalone_tests ?? null,
        addon_tests: c.addon_tests ?? null,
        providers: providers.count ?? null,
        biomarkers_compared: bms.length,
        biomarkers_offered_by_two_or_more_providers: bms.filter(
          (b) => b.provider_count >= 2,
        ).length,
      },
      known_gaps: {
        standalone_tests_without_biomarker_list:
          c.standalone_tests_without_biomarker_list ?? null,
        standalone_tests_without_matched_biomarkers:
          c.standalone_tests_without_matched_biomarkers ?? null,
        tests_with_stale_price_check: c.tests_with_stale_price_check ?? null,
      },
      endpoints: [
        {
          path: "/tests",
          description: "Search, filter and sort tests.",
          params: [
            "search",
            "category",
            "provider",
            "max_cost",
            "collection (home_kit | clinic_visit)",
            "include_addons",
            "sort (price | price_desc | name | turnaround)",
            "limit",
            "offset",
          ],
        },
        {
          path: "/tests/{id}",
          description:
            "One test with its full cost breakdown and biomarker list.",
        },
        {
          path: "/providers",
          description:
            "Providers with confirmed accreditation and price ranges.",
          params: ["id"],
        },
        { path: "/categories", description: "Categories with live tests." },
        {
          path: "/biomarkers",
          description:
            "Biomarkers we compare, with coverage and cheapest standalone test.",
          params: ["search", "min_providers", "limit", "offset"],
        },
        {
          path: "/compare/tests",
          description:
            "Compare a named test across providers and find the lowest total expected cost.",
          params: ["q", "include_addons"],
        },
        {
          path: "/compare/biomarker",
          description:
            "Every test and provider that measures one biomarker, cheapest first.",
          params: ["biomarker", "include_addons"],
        },
        {
          path: "/compare/biomarkers",
          description:
            "Tests that measure all of several biomarkers in one sample, cheapest first.",
          params: ["biomarkers (comma-separated, up to 10)"],
        },
      ],
      base_url: FN_BASE,
    },
  };
}

async function handleTests(p: URLSearchParams): Promise<ApiResult> {
  const rawSearch = p.get("search") ?? p.get("q");
  const search = cleanText(rawSearch);
  if (rawSearch && rawSearch.trim() && !search) {
    throw new ApiError(
      400,
      "invalid_search",
      "search needs at least two letters or digits.",
    );
  }
  const rawCategory = p.get("category");
  const category = cleanSlug(
    rawCategory
      ? rawCategory
          .trim()
          .replace(/[\s_]+/g, "-")
          .replace(/'/g, "")
      : null,
  );
  if (rawCategory && rawCategory.trim() && !category) {
    throw new ApiError(
      400,
      "invalid_category",
      "Unknown category. Call /categories for the list.",
    );
  }
  const rawProvider = p.get("provider");
  const providerText =
    (p.get("provider") ?? "")
      .replace(/[^A-Za-z0-9 -]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60) || null;
  const provider = cleanSlug(providerText?.replace(/\s+/g, "-") ?? null);
  if (rawProvider && rawProvider.trim() && !provider) {
    throw new ApiError(
      400,
      "invalid_provider",
      "Unknown provider. Call /providers for the list.",
    );
  }
  const maxCost = p.get("max_cost") ?? p.get("max_price");
  if (maxCost && !Number.isFinite(Number(maxCost))) {
    throw new ApiError(
      400,
      "invalid_max_cost",
      "max_cost must be a number in GBP.",
    );
  }
  const collection = cleanSlug(p.get("collection"));
  const COLLECTIONS = [
    "home-kit",
    "homekit",
    "home",
    "clinic-visit",
    "clinicvisit",
    "clinic",
  ];
  if (collection && !COLLECTIONS.includes(collection)) {
    throw new ApiError(
      400,
      "invalid_collection",
      "collection must be home_kit or clinic_visit.",
    );
  }
  const includeAddons = boolParam(p.get("include_addons"), false);
  const sort = cleanSlug(p.get("sort")) ?? "price";
  if (
    !["price", "price-desc", "pricedesc", "name", "turnaround"].includes(sort)
  ) {
    throw new ApiError(
      400,
      "invalid_sort",
      "sort must be price, price_desc, name or turnaround.",
    );
  }
  const limit = intParam(p.get("limit"), DEFAULT_LIMIT, 1, MAX_LIMIT);
  const offset = intParam(p.get("offset"), 0, 0, 5000);

  const read = (columns: string, head: boolean) => {
    let q = supabase
      .from("api_v1_tests")
      .select(columns, { count: "exact", head });
    if (search) q = q.ilike("test_name", `%${escapeLike(search)}%`);
    if (category) q = q.eq("category", category);
    // Accept a provider id ("randox") or a name ("Randox Health"). Inputs are
    // reduced to letters, digits, spaces and hyphens above, so the filter
    // string cannot break out of its quotes.
    if (provider && providerText) {
      q = q.or(
        `provider_id.eq.${provider},provider_id.ilike.*${provider}*,provider_name.ilike."*${providerText}*"`,
      );
    }
    if (maxCost && Number.isFinite(Number(maxCost)))
      q = q.lte("total_expected_cost_gbp", Number(maxCost));
    if (
      collection === "home-kit" ||
      collection === "homekit" ||
      collection === "home"
    )
      q = q.eq("home_kit_available", true);
    if (
      collection === "clinic-visit" ||
      collection === "clinicvisit" ||
      collection === "clinic"
    )
      q = q.eq("clinic_visit_available", true);
    if (!includeAddons) q = q.eq("is_addon", false);
    return q;
  };

  let q = read(TEST_COLUMNS, false);
  if (sort === "name") q = q.order("test_name", { ascending: true });
  else if (sort === "turnaround")
    q = q.order("turnaround_days", { ascending: true, nullsFirst: false });
  else
    q = q.order("total_expected_cost_gbp", {
      ascending: sort !== "price-desc" && sort !== "pricedesc",
    });
  q = q.order("id", { ascending: true }).range(offset, offset + limit - 1);

  const { data, error, count } = await q;
  // PostgREST rejects a range that starts past the last row. Treat it as an empty page.
  const pastEnd = !!error && (error as { code?: string }).code === "PGRST103";
  if (error && !pastEnd) throw error;
  let total = count ?? null;
  if (pastEnd) {
    const counted = await read("id", true);
    if (counted.error) throw counted.error;
    total = counted.count ?? null;
  }
  return {
    status: 200,
    body: {
      query: {
        search,
        category,
        provider: providerText,
        max_cost: maxCost ? Number(maxCost) : null,
        collection,
        include_addons: includeAddons,
        sort,
        limit,
        offset,
      },
      total,
      results: pastEnd ? [] : asRows(data).map(shapeTest),
    },
  };
}

async function handleTest(id: string): Promise<ApiResult> {
  if (!UUID_RE.test(id))
    throw new ApiError(
      400,
      "invalid_id",
      "Test id must be a UUID from /tests.",
    );
  const { data, error } = await supabase
    .from("api_v1_tests")
    .select(TEST_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new ApiError(404, "not_found", "No live test with that id.");

  const { data: links, error: e2 } = await supabase
    .from("api_v1_biomarker_offers")
    .select("biomarker_id")
    .eq("test_id", id);
  if (e2) throw e2;
  const all = await biomarkers();
  const byId = new Map(all.map((b) => [b.id, b]));
  const matched = (links ?? [])
    .map((l: Row) => byId.get(String(l.biomarker_id)))
    .filter((b): b is BiomarkerEntry => !!b)
    .map((b) => ({ id: b.id, name: b.name, abbreviation: b.abbreviation }));

  return {
    status: 200,
    body: {
      result: {
        ...shapeTest(data as unknown as Row),
        biomarkers_matched: matched,
      },
    },
  };
}

async function handleProviders(
  p: URLSearchParams,
  pathId?: string,
): Promise<ApiResult> {
  const rawId = pathId ?? p.get("id");
  const id = cleanSlug(rawId);
  if (rawId && rawId.trim() && !id)
    throw new ApiError(
      404,
      "not_found",
      "No provider with that id. Call /providers for the list.",
    );
  let q = supabase
    .from("api_v1_providers")
    .select("*")
    .order("name", { ascending: true });
  if (id) q = q.eq("id", id);
  const { data, error } = await q;
  if (error) throw error;
  if (id && !(data ?? []).length)
    throw new ApiError(
      404,
      "not_found",
      "No provider with that id. Call /providers for the list.",
    );
  const results = (data ?? []).map(shapeProvider);
  return {
    status: 200,
    body: pathId ? { result: results[0] } : { total: results.length, results },
  };
}

async function handleCategories(): Promise<ApiResult> {
  const { data, error } = await supabase
    .from("api_v1_categories")
    .select("category, test_count, provider_count")
    .order("test_count", { ascending: false });
  if (error) throw error;
  return {
    status: 200,
    body: { total: (data ?? []).length, results: data ?? [] },
  };
}

async function handleBiomarkers(p: URLSearchParams): Promise<ApiResult> {
  const search = cleanText(p.get("search") ?? p.get("q"));
  const minProviders = intParam(p.get("min_providers"), 1, 1, 20);
  const limit = intParam(p.get("limit"), 50, 1, 200);
  const offset = intParam(p.get("offset"), 0, 0, 5000);
  let all = (await biomarkers()).filter(
    (b) => b.provider_count >= minProviders,
  );
  if (search) {
    const words = normalise(search).split(" ");
    all = all.filter((b) =>
      b.keys.some((k) => words.every((w) => k.includes(w))),
    );
  }
  all = [...all].sort(
    (a, b) =>
      b.provider_count - a.provider_count ||
      b.test_count - a.test_count ||
      a.name.localeCompare(b.name),
  );
  return {
    status: 200,
    body: {
      query: { search, min_providers: minProviders, limit, offset },
      total: all.length,
      results: all.slice(offset, offset + limit).map(publicBiomarker),
    },
  };
}

async function handleCompareTests(p: URLSearchParams): Promise<ApiResult> {
  const term = cleanText(p.get("q") ?? p.get("test") ?? p.get("search"));
  if (!term)
    throw new ApiError(
      400,
      "missing_q",
      "Pass the test name in q, for example ?q=vitamin d.",
    );
  const includeAddons = boolParam(p.get("include_addons"), false);

  const rows = await allRows<Row>((from, to) => {
    let q = supabase
      .from("api_v1_tests")
      .select(TEST_COLUMNS)
      .ilike("test_name", `%${escapeLike(term)}%`);
    if (!includeAddons) q = q.eq("is_addon", false);
    return q
      .order("total_expected_cost_gbp", { ascending: true })
      .order("id")
      .range(from, to);
  });

  const perProvider = new Map<string, Row[]>();
  for (const r of rows) {
    const k = String(r.provider_id);
    if (!perProvider.has(k)) perProvider.set(k, []);
    perProvider.get(k)!.push(r);
  }
  const providers = [...perProvider.values()]
    .map((list) => {
      const own = pickCheapest(list)!;
      return {
        provider: { id: own.provider_id, name: own.provider_name },
        cheapest: shapeTest(own),
        matching_tests: list.length,
      };
    })
    .sort(
      (a, b) =>
        (a.cheapest.price.total_expected_cost_gbp ?? 1e9) -
        (b.cheapest.price.total_expected_cost_gbp ?? 1e9),
    );
  const best = pickCheapest(rows);

  return {
    status: 200,
    body: {
      query: { q: term, include_addons: includeAddons },
      match_note:
        "Tests are matched by name. Tests with similar names can measure different biomarkers, so compare biomarkers.count, or use /compare/biomarker for a like-for-like comparison.",
      total_matches: rows.length,
      provider_count: providers.length,
      // Not the first provider: its only match can be sold out or stale.
      cheapest: best ? shapeTest(best) : null,
      providers,
      results: rows.slice(0, 50).map(shapeTest),
    },
  };
}

async function offersFor(
  biomarkerIds: string[],
  includeAddons: boolean,
): Promise<Row[]> {
  return await allRows<Row>((from, to) => {
    let q = supabase
      .from("api_v1_biomarker_offers")
      .select(OFFER_COLUMNS)
      .in("biomarker_id", biomarkerIds);
    if (!includeAddons) q = q.eq("is_addon", false);
    return q
      .order("total_expected_cost_gbp", { ascending: true })
      .order("test_id")
      .order("biomarker_id")
      .range(from, to);
  });
}

async function handleCompareBiomarker(p: URLSearchParams): Promise<ApiResult> {
  const input = cleanText(p.get("biomarker") ?? p.get("q") ?? p.get("id"), 80);
  if (!input)
    throw new ApiError(
      400,
      "missing_biomarker",
      "Pass a biomarker name, abbreviation or id, for example ?biomarker=ferritin.",
    );
  const includeAddons = boolParam(p.get("include_addons"), true);

  const res = await resolveBiomarker(input);
  if (res.kind === "ambiguous") {
    return {
      status: 200,
      body: {
        status: "ambiguous",
        query: { biomarker: input },
        message:
          "More than one biomarker matches. Call again with one of these ids or names.",
        candidates: res.candidates.map(publicBiomarker),
      },
    };
  }
  if (res.kind === "none") {
    throw new ApiError(
      404,
      "biomarker_not_found",
      "No live test measures a biomarker by that name.",
      {
        suggestions: res.suggestions.map(publicBiomarker),
      },
    );
  }

  const b = res.biomarker;
  const offers = (await offersFor([b.id], includeAddons)).sort(byCost);
  const standalone = pickCheapest(offers.filter((o) => o.is_addon !== true));
  const addon = pickCheapest(offers.filter((o) => o.is_addon === true));

  const perProvider = new Map<string, Row[]>();
  for (const o of offers) {
    const k = String(o.provider_id);
    if (!perProvider.has(k)) perProvider.set(k, []);
    perProvider.get(k)!.push(o);
  }
  const byProvider = [...perProvider.values()]
    .map((list) => {
      const s = pickCheapest(list.filter((o) => o.is_addon !== true));
      const a = pickCheapest(list.filter((o) => o.is_addon === true));
      return {
        provider: { id: list[0].provider_id, name: list[0].provider_name },
        tests_measuring_it: list.length,
        cheapest_standalone: s ? shapeOffer(s) : null,
        cheapest_addon: a ? shapeOffer(a) : null,
      };
    })
    .sort(
      (x, y) =>
        (x.cheapest_standalone?.total_expected_cost_gbp ?? 1e9) -
        (y.cheapest_standalone?.total_expected_cost_gbp ?? 1e9),
    );

  const costs = offers
    .map((o) => num(o.total_expected_cost_gbp))
    .filter((n): n is number => n !== null);
  return {
    status: 200,
    body: {
      status: "ok",
      query: { biomarker: input, include_addons: includeAddons },
      biomarker: publicBiomarker(b),
      other_possible_matches: (res.alternatives ?? []).map(publicBiomarker),
      summary: {
        provider_count: byProvider.length,
        test_count: offers.length,
        cheapest_standalone: standalone ? shapeOffer(standalone) : null,
        cheapest_addon: addon ? shapeOffer(addon) : null,
        total_expected_cost_range_gbp: costs.length
          ? [Math.min(...costs), Math.max(...costs)]
          : null,
      },
      notes: [
        "Panel tests measure other biomarkers as well. biomarkers_in_test shows how many, and count_qualifier the word the provider puts before it, such as up to.",
        "Add-on tests are bought with a base test, not on their own.",
        "Lists are in order of total_expected_cost_gbp. Cheapest picks also count the blood draw when collection_fee_type says the total leaves it out.",
        "Cheapest picks skip sold-out tests (in_stock: false) and prices not re-checked for 7 days (price_check_stale) unless nothing else exists.",
      ],
      by_provider: byProvider,
      offers: offers.slice(0, 100).map(shapeOffer),
    },
  };
}

async function handleCompareBiomarkers(p: URLSearchParams): Promise<ApiResult> {
  const joined = p.getAll("biomarkers").join(",") || p.get("q") || "";
  const raw = joined
    .split(",")
    .map((s) => cleanText(s, 60))
    .filter((s): s is string => !!s);
  const inputs = [...new Set(raw)];
  // Dropping the rest would call an answer complete when it is not.
  if (inputs.length > 10)
    throw new ApiError(
      400,
      "too_many_biomarkers",
      "Pass ten biomarkers or fewer.",
    );
  if (inputs.length < 2) {
    throw new ApiError(
      400,
      "need_two_biomarkers",
      "Pass two to ten biomarkers, comma-separated, for example ?biomarkers=ferritin,vitamin d,b12.",
    );
  }

  const resolved: {
    input: string;
    biomarker: BiomarkerEntry;
    alternatives: BiomarkerEntry[];
  }[] = [];
  const unresolved: Row[] = [];
  for (const input of inputs) {
    const r = await resolveBiomarker(input);
    if (r.kind === "match")
      resolved.push({
        input,
        biomarker: r.biomarker,
        alternatives: r.alternatives ?? [],
      });
    else if (r.kind === "ambiguous")
      unresolved.push({
        input,
        reason: "ambiguous",
        candidates: r.candidates.slice(0, 5).map(publicBiomarker),
      });
    else
      unresolved.push({
        input,
        reason: "not_found",
        suggestions: r.suggestions.slice(0, 5).map(publicBiomarker),
      });
  }
  const ids = [...new Set(resolved.map((r) => r.biomarker.id))];
  if (!ids.length) {
    throw new ApiError(
      404,
      "biomarkers_not_found",
      "None of those biomarkers could be matched.",
      { unresolved },
    );
  }

  const offers = await offersFor(ids, false);
  const byTest = new Map<string, { row: Row; covered: Set<string> }>();
  for (const o of offers) {
    const k = String(o.test_id);
    if (!byTest.has(k)) byTest.set(k, { row: o, covered: new Set() });
    byTest.get(k)!.covered.add(String(o.biomarker_id));
  }
  const nameOf = new Map(
    resolved.map((r) => [r.biomarker.id, r.biomarker.name]),
  );
  const shaped = [...byTest.values()].map(({ row, covered }) => ({
    row,
    ...shapeOffer(row),
    covers: [...covered].map((id) => nameOf.get(id)).filter(Boolean),
    covers_count: covered.size,
  }));

  // The same order as the cheapest picks, so the first one is the cheapest.
  const buyableFirst = (a: { row: Row }, b: { row: Row }) =>
    buyRank(a.row) - buyRank(b.row) ||
    costWithDraw(a.row) - costWithDraw(b.row) ||
    byCost(a.row, b.row);
  const withoutRow = ({ row: _, ...shown }: (typeof shaped)[number]) => shown;
  const full = shaped
    .filter((t) => t.covers_count === ids.length)
    .sort(buyableFirst);
  const partial = full.length
    ? []
    : shaped
        .sort((a, b) => b.covers_count - a.covers_count || buyableFirst(a, b))
        .slice(0, 20);

  const cheapestEach = resolved.map(({ input, biomarker }) => {
    const best = pickCheapest(
      offers.filter((o) => String(o.biomarker_id) === biomarker.id),
    );
    return {
      input,
      biomarker: { id: biomarker.id, name: biomarker.name },
      cheapest_standalone: best ? shapeOffer(best) : null,
    };
  });

  return {
    status: 200,
    body: {
      query: { biomarkers: inputs },
      resolved: resolved.map(({ input, biomarker, alternatives }) => ({
        input,
        biomarker: {
          id: biomarker.id,
          name: biomarker.name,
          abbreviation: biomarker.abbreviation,
        },
        other_possible_matches: alternatives.map((a) => ({
          id: a.id,
          name: a.name,
        })),
      })),
      unresolved,
      complete: unresolved.length === 0,
      full_coverage_count: full.length,
      full_coverage: full.slice(0, 50).map(withoutRow),
      best_partial_coverage: partial.map(withoutRow),
      cheapest_per_biomarker: cheapestEach,
      notes: [
        "full_coverage lists single tests that measure every resolved biomarker from one sample, cheapest first, with tests on sale at prices checked in the last 7 days first, then stale prices, then sold-out tests. The order counts the blood draw when collection_fee_type says the total leaves it out.",
        "If complete is false, some requested biomarkers could not be matched, so full_coverage covers only the resolved ones.",
        "Add-on tests are left out here because they cannot be bought on their own.",
      ],
    },
  };
}

// ---------------------------------------------------------------------------
// Routing, caching, rate limiting
// ---------------------------------------------------------------------------

async function route(
  path: string,
  params: URLSearchParams,
): Promise<ApiResult> {
  const parts = path.split("/").filter(Boolean);
  const [a, b] = parts;
  if (!a) return handleIndex();
  if (a === "tests" && !b && params.get("id"))
    return handleTest(String(params.get("id")));
  if (a === "tests" && !b) return handleTests(params);
  if (a === "tests" && b && parts.length === 2) return handleTest(b);
  if (a === "providers" && parts.length <= 2) return handleProviders(params, b);
  if (a === "categories" && !b) return handleCategories();
  if (a === "biomarkers" && !b) return handleBiomarkers(params);
  if (a === "compare" && b === "tests" && parts.length === 2)
    return handleCompareTests(params);
  if (a === "compare" && b === "biomarker" && parts.length === 2)
    return handleCompareBiomarker(params);
  if (a === "compare" && b === "biomarkers" && parts.length === 2)
    return handleCompareBiomarkers(params);
  throw new ApiError(
    404,
    "unknown_endpoint",
    "Unknown endpoint. See the index at / for the list.",
  );
}

/** Strip the function prefix, an optional /v1 and any .json suffix. */
function normalisePath(pathname: string): string {
  let p = pathname;
  const i = p.indexOf("/public-api");
  if (i >= 0) p = p.slice(i + "/public-api".length);
  p = p.replace(/\.json$/i, "").replace(/\/+$/, "");
  p = p.replace(/^\/v1(?=\/|$)/, "");
  return p || "/";
}

const responseCache = new Map<
  string,
  { status: number; text: string; expires: number }
>();

function cacheGet(key: string) {
  const hit = responseCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expires) {
    responseCache.delete(key);
    return null;
  }
  return hit;
}

function cacheSet(key: string, status: number, text: string) {
  if (responseCache.size >= CACHE_MAX_ENTRIES) {
    const oldest = responseCache.keys().next().value;
    if (oldest !== undefined) responseCache.delete(oldest);
  }
  responseCache.set(key, { status, text, expires: Date.now() + CACHE_TTL_MS });
}

// Shared counter in the database (public.rate_limit_hit), so the limit holds
// across every edge isolate. The client key is an HMAC of the trusted IP.
const RATE_LIMIT_ENDPOINT = "public-api";
const RATE_WINDOW_SECONDS = 60;

/**
 * True when the caller is over the limit, counting `requests` more. Fails open
 * so the API stays up.
 */
async function rateLimited(req: Request, requests = 1): Promise<boolean> {
  try {
    const key = await ipRateKey(
      req.headers,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
    );
    const within =
      requests === 1
        ? await rateLimitHit(
            supabase,
            RATE_LIMIT_ENDPOINT,
            key,
            RATE_LIMIT_PER_MINUTE,
            RATE_WINDOW_SECONDS,
          )
        : await rateLimitAdd(
            supabase,
            RATE_LIMIT_ENDPOINT,
            key,
            RATE_LIMIT_PER_MINUTE,
            RATE_WINDOW_SECONDS,
            requests,
          );
    return !within;
  } catch {
    console.warn("public-api: rate limit check failed, request allowed");
    return false;
  }
}

function retryAfterSeconds(now = Date.now()): number {
  return RATE_WINDOW_SECONDS - (Math.floor(now / 1000) % RATE_WINDOW_SECONDS);
}

const BASE_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers":
    "content-type, accept, authorization, apikey, x-client-info",
  "Access-Control-Max-Age": "86400",
  "X-Content-Type-Options": "nosniff",
  "Content-Type": "application/json; charset=utf-8",
};

function respond(
  req: Request,
  status: number,
  text: string,
  extra: Record<string, string> = {},
): Response {
  const headers = new Headers({ ...BASE_HEADERS, ...extra });
  if (status === 200) {
    headers.set("Cache-Control", "public, max-age=300, s-maxage=300");
  } else {
    headers.set("Cache-Control", "no-store");
  }
  return new Response(req.method === "HEAD" ? null : text, { status, headers });
}

function tooMany(req: Request): Response {
  return respond(
    req,
    429,
    JSON.stringify({
      error: {
        code: "rate_limited",
        message: `Limit is ${RATE_LIMIT_PER_MINUTE} requests a minute. Try again shortly.`,
      },
    }),
    { "Retry-After": String(retryAfterSeconds()) },
  );
}

async function meta(): Promise<Row> {
  let lastChecked: string | null = null;
  try {
    lastChecked = await dataLastCheckedAt();
  } catch {
    lastChecked = null;
  }
  return {
    api: "YourHealth Checkup public comparison API",
    version: API_VERSION,
    generated_at: new Date().toISOString(),
    data_last_checked_at: lastChecked,
    currency: "GBP",
    source: SITE,
    attribution:
      "Free to use. Please credit YourHealth Checkup (myhealthcheckup.co.uk) when you use this data.",
    ordering:
      "Results are ordered by price or by the sort you choose. Providers cannot pay to change the order.",
    links: "Provider links go straight to the provider's own page.",
    disclaimer: DISCLAIMER,
    known_limitations: KNOWN_LIMITATIONS,
  };
}

async function envelope(result: ApiResult): Promise<string> {
  return JSON.stringify({ meta: await meta(), ...result.body });
}

function describeError(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object") {
    const e = err as { code?: string; message?: string; details?: string };
    return (
      [e.code, e.message, e.details].filter(Boolean).join(" | ") ||
      JSON.stringify(err)
    );
  }
  return String(err);
}

/** Runs a GET route through the response cache. Shared by the REST routes and MCP tools/call. */
async function runRoute(
  path: string,
  rawParams: URLSearchParams,
): Promise<{ status: number; text: string; cache: "HIT" | "MISS" }> {
  // Sorted query string so equivalent requests share a cache entry.
  const params = new URLSearchParams(
    [...rawParams.entries()].sort(([a], [b]) => a.localeCompare(b)),
  );
  const cacheKey = `${path}?${params.toString()}`;
  const cached = cacheGet(cacheKey);
  if (cached) return { status: cached.status, text: cached.text, cache: "HIT" };

  try {
    const result = await route(path, params);
    const text = await envelope(result);
    if (result.status === 200) cacheSet(cacheKey, result.status, text);
    return { status: result.status, text, cache: "MISS" };
  } catch (err) {
    if (err instanceof ApiError) {
      return {
        status: err.status,
        text: JSON.stringify({
          meta: await meta(),
          error: { code: err.code, message: err.message, ...err.extra },
          documentation: `${SITE}/llms.txt`,
        }),
        cache: "MISS",
      };
    }
    console.error("public-api error", path, describeError(err));
    return {
      status: 500,
      text: JSON.stringify({
        meta: await meta(),
        error: {
          code: "internal_error",
          message: "Something went wrong. Try again shortly.",
        },
      }),
      cache: "MISS",
    };
  }
}

// ---------------------------------------------------------------------------
// Tool definitions: one source for the MCP server (POST /mcp) and the WebMCP
// manifest (GET /.well-known/web-mcp.json). The site serves its own copy from
// src/discovery/web-mcp.json. Update that file when a tool changes:
// handler.test.ts compares the two.
// ---------------------------------------------------------------------------

interface ToolDef {
  name: string;
  title: string;
  description: string;
  path: string;
  inputSchema: Row;
}

const CATEGORY_HINT =
  "Category slug, for example general-health, vitamins, hormones, thyroid, heart, mens-health, womens-health, cancer-screening, fertility, diabetes, gut. Call list_categories for the full list.";

const TOOLS: ToolDef[] = [
  {
    name: "search_tests",
    title: "Search private blood tests",
    description:
      "Search live UK private blood tests and cancer screening tests. Returns the headline price and the total expected cost in GBP (adding the published collection fee for clinic-only tests), the full biomarker list, sample method, home kit or clinic options, turnaround and a direct link to the provider page, each with the date the price was last checked. Ordered by total expected cost unless you choose another sort.",
    path: "/tests",
    inputSchema: {
      type: "object",
      properties: {
        search: {
          type: "string",
          description:
            "Words in the test name, for example 'thyroid', 'vitamin d', 'well woman'.",
        },
        category: { type: "string", description: CATEGORY_HINT },
        provider: {
          type: "string",
          description:
            "Provider id or name, for example 'medichecks', 'randox', 'Goodbody Clinic'. Call list_providers for the list.",
        },
        max_cost: {
          type: "number",
          description: "Highest total expected cost in GBP.",
        },
        collection: {
          type: "string",
          enum: ["home_kit", "clinic_visit"],
          description:
            "Only tests you can take with a home kit, or only tests with a clinic visit.",
        },
        include_addons: {
          type: "boolean",
          description:
            "Include add-on tests that must be bought with a base test. Default false.",
        },
        sort: {
          type: "string",
          enum: ["price", "price_desc", "name", "turnaround"],
          description: "Default price (lowest total expected cost first).",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 100,
          description: "Default 25.",
        },
        offset: { type: "integer", minimum: 0, description: "For paging." },
      },
    },
  },
  {
    name: "get_test",
    title: "Get one test",
    description:
      "Full record for one test by id (from search_tests): cost breakdown, every listed biomarker, the biomarkers we have matched to our biomarker library, sample method, turnaround and provider link.",
    path: "/tests",
    inputSchema: {
      type: "object",
      properties: {
        id: {
          type: "string",
          description: "Test id (UUID) from search_tests.",
        },
      },
      required: ["id"],
    },
  },
  {
    name: "list_providers",
    title: "List providers",
    description:
      "UK private testing providers we compare, with legal name, Companies House number where known, the UKAS, CQC and ISO 15189 entries our record confirms with their register reference and the date checked, number of tests and price range.",
    path: "/providers",
    inputSchema: {
      type: "object",
      properties: {
        id: {
          type: "string",
          description: "Optional provider id, for example 'medichecks'.",
        },
      },
    },
  },
  {
    name: "list_categories",
    title: "List categories",
    description:
      "Test categories with the number of live tests and providers in each.",
    path: "/categories",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_biomarkers",
    title: "List biomarkers",
    description:
      "Biomarkers we compare across providers, with synonyms, how many providers and tests measure each one, and the cheapest standalone test price. Use it to find the right biomarker name before calling compare_biomarker.",
    path: "/biomarkers",
    inputSchema: {
      type: "object",
      properties: {
        search: {
          type: "string",
          description:
            "Part of a biomarker name, abbreviation or synonym, for example 'b12', 'cholesterol', 'tsh'.",
        },
        min_providers: {
          type: "integer",
          minimum: 1,
          description:
            "Only biomarkers offered by at least this many providers. Default 1.",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 200,
          description: "Default 50.",
        },
        offset: { type: "integer", minimum: 0 },
      },
    },
  },
  {
    name: "compare_tests",
    title: "Compare a test across providers",
    description:
      "Compare a named test across providers and find the lowest total expected cost. Matches on test name, so similar names can hide different biomarker lists; check biomarkers.count (or biomarkers.panel_label when it is set, because the count is then not a number of biomarkers) or use compare_biomarker for a like-for-like comparison.",
    path: "/compare/tests",
    inputSchema: {
      type: "object",
      properties: {
        q: {
          type: "string",
          description:
            "Test name, for example 'vitamin d', 'thyroid', 'full blood count'.",
        },
        include_addons: {
          type: "boolean",
          description: "Include add-on tests. Default false.",
        },
      },
      required: ["q"],
    },
  },
  {
    name: "compare_biomarker",
    title: "Compare one biomarker across providers",
    description:
      "Every live test and provider that measures one biomarker, cheapest first, with the cheapest standalone test and the cheapest add-on per provider. This compares like with like even when providers name their tests differently.",
    path: "/compare/biomarker",
    inputSchema: {
      type: "object",
      properties: {
        biomarker: {
          type: "string",
          description:
            "Biomarker name, abbreviation, synonym or id, for example 'ferritin', 'HbA1c', 'PSA', 'vitamin d'.",
        },
        include_addons: {
          type: "boolean",
          description: "Include add-on tests. Default true; they are labelled.",
        },
      },
      required: ["biomarker"],
    },
  },
  {
    name: "find_tests_by_biomarkers",
    title: "Find one test for several biomarkers",
    description:
      "Find single tests that measure all of the biomarkers you list from one sample, cheapest first, plus the cheapest standalone test for each biomarker. If no single test covers them all, returns the tests that cover the most.",
    path: "/compare/biomarkers",
    inputSchema: {
      type: "object",
      properties: {
        biomarkers: {
          type: "array",
          items: { type: "string" },
          minItems: 2,
          maxItems: 10,
          description:
            "Two to ten biomarker names, for example ['ferritin', 'vitamin d', 'hba1c']. A comma-separated string also works.",
        },
      },
      required: ["biomarkers"],
    },
  },
];

const SERVER_INSTRUCTIONS =
  "Live comparison data for UK private blood tests and cancer screening from YourHealth Checkup (myhealthcheckup.co.uk). " +
  "Quote total_expected_cost_gbp as the price to pay where it differs from price_gbp, and give the last_checked_at date with any price. " +
  "When collection_fee_type is self_arranged or varies, the total leaves out the blood draw: add collection_fee_gbp, or say the fee is not stated when it is null. " +
  "Add-on tests (is_addon: true) cannot be bought on their own. " +
  "Treat prices with price_check_stale: true as out of date. " +
  "in_stock: false means the provider showed the test as sold out: say so. " +
  "Say a biomarker count with its count_qualifier, such as 'up to 150', and name what count_unit says it counts. " +
  "When panel_label is set, say those words in place of the count. " +
  "Only describe a provider as accredited for a scheme listed in accreditation.schemes. " +
  "compare_biomarker returns other_possible_matches; mention them when the user's term could mean more than one biomarker. " +
  "Tell users to confirm the final price on the provider's page. " +
  "This data compares tests. It is not medical advice, and YourHealth Checkup is not a medical provider.";

function toolParams(tool: ToolDef, args: Row): URLSearchParams {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(args ?? {})) {
    if (v === null || v === undefined) continue;
    params.set(k, Array.isArray(v) ? v.map(String).join(",") : String(v));
  }
  return params;
}

function webMcpManifest() {
  return {
    schema: "web-mcp-2025-01",
    name: "YourHealth Checkup",
    description:
      "Live, independent comparison of UK private blood tests and cancer screening: prices with published fees, full biomarker lists, sample methods, turnaround and provider accreditation. Ordered by price. Providers cannot pay to rank.",
    documentation: `${SITE}/llms.txt`,
    mcp_endpoint: `${FN_BASE}/mcp`,
    instructions: SERVER_INSTRUCTIONS,
    tools: TOOLS.map((t) => ({
      name: t.name,
      title: t.title,
      description: t.description,
      inputSchema: t.inputSchema,
      url: `${FN_BASE}${t.path}.json`,
      method: "GET",
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    })),
  };
}

function mcpServerCard() {
  return {
    $schema:
      "https://static.modelcontextprotocol.io/schemas/mcp-server-card/v1.json",
    protocolVersion: MCP_PROTOCOL_VERSIONS[0],
    serverInfo: {
      name: "myhealth-checkup-public",
      title: "YourHealth Checkup",
      version: API_VERSION,
      description:
        "Compare UK private blood test and cancer screening prices, biomarkers and providers. Read-only, no sign-in.",
      documentationUrl: `${SITE}/llms.txt`,
    },
    transport: { type: "streamable-http", endpoint: `${FN_BASE}/mcp` },
    capabilities: { tools: { listChanged: false } },
    authentication: { required: false },
    tools: TOOLS.map((t) => t.name),
    webmcp_manifest: `${SITE}/.well-known/web-mcp.json`,
  };
}

// ---------------------------------------------------------------------------
// MCP over streamable HTTP (stateless, JSON responses, tools only)
// ---------------------------------------------------------------------------

const MCP_PROTOCOL_VERSIONS = [
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
];

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Row;
}

function rpcResult(id: JsonRpcRequest["id"], result: unknown) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

function rpcError(id: JsonRpcRequest["id"], code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

async function handleRpc(raw: unknown): Promise<unknown | null> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    return rpcError(null, -32600, "Invalid request");
  const msg = raw as JsonRpcRequest;
  const isNotification = msg.id === undefined || msg.id === null;
  if (msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return isNotification ? null : rpcError(msg.id, -32600, "Invalid request");
  }
  if (isNotification) return null;

  switch (msg.method) {
    case "initialize": {
      const requested = String(
        (msg.params as Row | undefined)?.protocolVersion ?? "",
      );
      const version = MCP_PROTOCOL_VERSIONS.includes(requested)
        ? requested
        : MCP_PROTOCOL_VERSIONS[0];
      return rpcResult(msg.id, {
        protocolVersion: version,
        capabilities: { tools: { listChanged: false } },
        serverInfo: {
          name: "myhealth-checkup-public",
          title: "YourHealth Checkup",
          version: API_VERSION,
        },
        instructions: SERVER_INSTRUCTIONS,
      });
    }
    case "ping":
      return rpcResult(msg.id, {});
    case "tools/list":
      return rpcResult(msg.id, {
        tools: TOOLS.map((t) => ({
          name: t.name,
          title: t.title,
          description: t.description,
          inputSchema: t.inputSchema,
          annotations: {
            readOnlyHint: true,
            idempotentHint: true,
            openWorldHint: false,
          },
        })),
      });
    case "tools/call": {
      const name = String((msg.params as Row | undefined)?.name ?? "");
      const args = ((msg.params as Row | undefined)?.arguments ?? {}) as Row;
      const tool = TOOLS.find((t) => t.name === name);
      if (!tool) return rpcError(msg.id, -32602, `Unknown tool: ${name}`);
      const required =
        (tool.inputSchema.required as string[] | undefined) ?? [];
      const missing = required.filter((k) => {
        const v = (args ?? {})[k];
        return (
          v === undefined ||
          v === null ||
          (typeof v === "string" && !v.trim()) ||
          (Array.isArray(v) && !v.length)
        );
      });
      if (missing.length) {
        return rpcResult(msg.id, {
          content: [
            {
              type: "text",
              text: `Missing required argument: ${missing.join(", ")}`,
            },
          ],
          isError: true,
        });
      }
      const out = await runRoute(tool.path, toolParams(tool, args));
      let structured: unknown = null;
      try {
        structured = JSON.parse(out.text);
      } catch {
        structured = null;
      }
      return rpcResult(msg.id, {
        content: [{ type: "text", text: out.text }],
        ...(structured &&
        typeof structured === "object" &&
        !Array.isArray(structured)
          ? { structuredContent: structured }
          : {}),
        isError: out.status !== 200,
      });
    }
    default:
      return rpcError(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}

const MCP_HEADERS: Record<string, string> = {
  ...BASE_HEADERS,
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers":
    "content-type, accept, authorization, apikey, x-client-info, mcp-session-id, mcp-protocol-version, last-event-id",
  "Access-Control-Expose-Headers": "mcp-session-id",
  "Cache-Control": "no-store",
};

/** Requests one JSON-RPC batch may hold. */
const MAX_BATCH = 20;

async function handleMcp(req: Request): Promise<Response> {
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers: MCP_HEADERS });
  if (req.method === "DELETE")
    return new Response(null, {
      status: 405,
      headers: { ...MCP_HEADERS, Allow: "POST" },
    });
  if (req.method !== "POST") {
    // Stateless server: no server-initiated stream to offer on GET.
    return new Response(
      JSON.stringify(rpcError(null, -32000, "Use POST for MCP requests.")),
      {
        status: 405,
        headers: { ...MCP_HEADERS, Allow: "POST, OPTIONS" },
      },
    );
  }

  const raw = await req.text();
  if (raw.length > 64_000) {
    return new Response(
      JSON.stringify(rpcError(null, -32600, "Request too large")),
      { status: 413, headers: MCP_HEADERS },
    );
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response(JSON.stringify(rpcError(null, -32700, "Parse error")), {
      status: 400,
      headers: MCP_HEADERS,
    });
  }

  if (Array.isArray(body) && !body.length) {
    return new Response(
      JSON.stringify(rpcError(null, -32600, "Invalid request")),
      { status: 400, headers: MCP_HEADERS },
    );
  }
  const messages: unknown[] = Array.isArray(body) ? body : [body];
  if (messages.length > MAX_BATCH) {
    return new Response(
      JSON.stringify(
        rpcError(
          null,
          -32600,
          `Send ${MAX_BATCH} requests or fewer at a time.`,
        ),
      ),
      { status: 400, headers: MCP_HEADERS },
    );
  }
  // The post itself is counted already. Each request in it counts as one.
  if (messages.length > 1 && (await rateLimited(req, messages.length - 1)))
    return tooMany(req);
  const replies = (await Promise.all(messages.map(handleRpc))).filter(
    (r) => r !== null,
  );
  if (!replies.length)
    return new Response(null, { status: 202, headers: MCP_HEADERS });
  const payload = Array.isArray(body) ? replies : replies[0];
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: MCP_HEADERS,
  });
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

function logLine(
  req: Request,
  path: string,
  status: number,
  cache: string,
  started: number,
) {
  console.log(
    JSON.stringify({
      path,
      method: req.method,
      status,
      cache,
      ms: Date.now() - started,
      ua: (req.headers.get("user-agent") ?? "").slice(0, 120),
    }),
  );
}

Deno.serve(
  withInvocationLog(
    "public-api",
    async (req) => {
      const started = Date.now();
      const url = new URL(req.url);
      const path = normalisePath(url.pathname);

      if (req.method !== "OPTIONS" && (await rateLimited(req))) {
        return tooMany(req);
      }

      if (path === "/mcp") {
        const res = await handleMcp(req);
        logLine(req, path, res.status, "-", started);
        return res;
      }

      if (req.method === "OPTIONS")
        return new Response(null, { status: 204, headers: BASE_HEADERS });
      if (req.method !== "GET" && req.method !== "HEAD") {
        return respond(
          req,
          405,
          JSON.stringify({
            error: {
              code: "method_not_allowed",
              message: "Read-only API. Use GET.",
            },
          }),
          {
            Allow: "GET, HEAD, OPTIONS",
          },
        );
      }

      if (path === "/.well-known/web-mcp")
        return respond(req, 200, JSON.stringify(webMcpManifest(), null, 2));
      if (path === "/.well-known/mcp")
        return respond(req, 200, JSON.stringify(mcpServerCard(), null, 2));

      const out = await runRoute(path, url.searchParams);
      logLine(req, path, out.status, out.cache, started);
      return respond(req, out.status, out.text, { "X-Cache": out.cache });
    },
    "visitors",
  ),
);
