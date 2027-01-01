import { allRows } from "../../supabase/functions/_shared/all-rows";
import { FERRITIN_GROUPS } from "@/data/priceGuideContent";
import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { publicCatalogueRead } from "./public-catalogue-memo";
import { withoutSoldOut } from "./sold-out-tests";
import { PROVIDER_NAMES, normalizeProviderId } from "@/constants/providers";
import {
  routeNote,
  routeShortLabel,
  type RouteOffer,
} from "@/lib/collection-routes";
import {
  COLLECTION_NOT_STATED,
  displayTurnaround,
  TURNAROUND_NOT_STATED,
} from "@/lib/resolve-test-fields";
import { priceRows } from "@/lib/viewPricing";

/**
 * Data for the /tests/blood-tests hub (content plan hub model, 23/12/2026).
 *
 * Prices come from the unified_provider_tests view, the site's single source
 * of all-in prices. Each table compares one kind of test like for like: the
 * lowest-priced matching test from each provider, cheapest first. Ordering is
 * by price only, so no provider can pay for a higher place. Each test is ranked
 * by its cheapest route that covers taking the sample, and the row names that
 * route. A provider that states no such price is named under the table instead
 * (23/12/2026, from review of #98).
 *
 * Two reads run in parallel: a one-column read that counts every blood test
 * listed, and a read of the tests whose names can match a table. The page
 * embeds only the summary below, never the raw rows.
 */

export interface HubTestRow {
  id: string;
  providerId: string;
  provider: string;
  testName: string;
  biomarkerCount: number | null;
  /** The provider's own words for its count, such as "Up to 150 biomarkers". */
  countLabel?: string | null;
  /** All-in price: the test, taking the sample and any review you must pay. */
  total: number;
  /** True when the provider states a lowest collection fee, not a fixed one. */
  isFrom: boolean;
  /** How the all-in price breaks down. */
  priceNote: string | null;
  sample: string;
  /** The route the all-in price buys: home kit, clinic visit or nurse visit. */
  collection: string;
  turnaround: string;
  href: string;
}

interface HubGroupLink {
  to: string;
  /** Anchor text, read mid-sentence. */
  label: string;
}

export interface HubGroup {
  key: string;
  title: string;
  /** Which tests the table compares, shown under its heading. */
  rule: string;
  links: HubGroupLink[];
  rows: HubTestRow[];
  /**
   * Providers with matching tests that state no price covering the blood draw.
   * They are named under the table, not ranked against all-in prices.
   */
  leftOut: string[];
}

interface ProviderFeeNote {
  provider: string;
  note: string;
}

export interface BloodTestsHub {
  totalTests: number;
  providerCount: number;
  /** Oldest and newest price check among the rows shown. */
  checkedFrom: string | null;
  checkedTo: string | null;
  groups: HubGroup[];
  /** Each provider's own collection-fee wording, for the rows shown. */
  feeNotes: ProviderFeeNote[];
}

/** Sample types taken from blood. Urine, stool, saliva and swab tests are left out. */
const BLOOD_SAMPLE_TYPES: readonly string[] = [
  "venous",
  "finger_prick",
  "capillary",
  "multiple",
];

const ROWS_PER_GROUP = 5;

export interface GroupSpec {
  key: string;
  title: string;
  rule: string;
  links: HubGroupLink[];
  /** Server-side name filter fragments (ilike, OR-matched). */
  fragments: readonly string[];
  match: RegExp;
  exclude?: RegExp;
  minBiomarkers?: number;
  maxBiomarkers?: number;
}

/** Table order on the page. */
export const HUB_GROUPS: readonly GroupSpec[] = [
  {
    key: "full-body",
    title: "Full body blood tests",
    rule: "General health panels of 20 or more biomarkers.",
    links: [{ to: "/tests/general-health", label: "all general health tests" }],
    fragments: [
      "general health",
      "well person",
      "well man",
      "well woman",
      "essential blood test",
      "core health",
      "vital check",
      "full biochemistry",
      "comprehensive profile",
      "health screening",
      "full health assessment",
      "full body",
      "optimal health",
      "complete blood test",
    ],
    match:
      /\b(general health|well person|well man|well woman|essential blood test|core health|vital check|full biochemistry|comprehensive profile|health screening|full health assessment|full body|optimal health|complete blood test)\b/i,
    minBiomarkers: 20,
  },
  {
    key: "thyroid",
    title: "Thyroid function tests",
    rule: "Up to six thyroid markers, such as TSH (thyroid-stimulating hormone) and free T4 (the main thyroid hormone).",
    links: [
      { to: "/guides/thyroid-test", label: "thyroid test guide" },
      { to: "/tests/thyroid", label: "all thyroid tests" },
    ],
    fragments: ["thyroid"],
    match: /\bthyroid\b/i,
    exclude: /levothyroxine|antibod/i,
    maxBiomarkers: 6,
  },
  {
    key: "vitamin-d",
    title: "Vitamin D tests",
    rule: "Vitamin D on its own.",
    links: [
      { to: "/guides/vitamin-d-test", label: "vitamin D test guide" },
      { to: "/tests/vitamins", label: "all vitamin and mineral tests" },
    ],
    fragments: ["vitamin d"],
    match: /\bvitamin d\b/i,
    maxBiomarkers: 2,
  },
  {
    key: "cholesterol",
    title: "Cholesterol tests",
    rule: "Lipid profiles (tests of blood fats) of four to eight markers, including HDL and LDL cholesterol.",
    links: [{ to: "/tests/heart", label: "all heart and cholesterol tests" }],
    fragments: ["cholesterol", "lipid"],
    match: /\b(cholesterol|lipid)/i,
    minBiomarkers: 4,
    maxBiomarkers: 8,
  },
  {
    key: "hba1c",
    title: "HbA1c (diabetes) tests",
    rule: "HbA1c shows your average blood sugar over the last two to three months.",
    links: [{ to: "/tests/diabetes", label: "all diabetes tests" }],
    fragments: ["hba1c", "a1c"],
    match: /\b(hba1c|a1c)\b/i,
    maxBiomarkers: 2,
  },
  {
    key: "testosterone",
    title: "Testosterone tests",
    rule: "Up to four markers, such as total and free testosterone and SHBG (the protein that carries testosterone).",
    links: [
      { to: "/guides/testosterone-test", label: "testosterone test guide" },
      { to: "/tests/hormones", label: "all hormone tests" },
    ],
    fragments: ["testosterone"],
    match: /\btestosterone\b/i,
    exclude: /\b(trt|replacement)\b/i,
    maxBiomarkers: 4,
  },
  {
    key: "psa",
    title: "PSA (prostate) tests",
    rule: "Up to three markers, including PSA (prostate-specific antigen, a protein made by the prostate).",
    links: [{ to: "/tests/cancer", label: "all cancer screening tests" }],
    fragments: ["psa", "prostate specific antigen"],
    match: /\b(psa|prostate specific antigen)\b/i,
    exclude: /stockholm/i,
    maxBiomarkers: 3,
  },
];

const ROW_COLUMNS =
  "id, provider_id, test_name, biomarker_count, turnaround_days_text, sample_type, url";

type HubPriceFields =
  | "price"
  | "collection_routes"
  | "collection_fee_note"
  | "price_checked_at"
  | "count_label";
type HubListingRow = Omit<HubViewRow, HubPriceFields>;

export interface HubViewRow {
  id: string;
  provider_id: string | null;
  test_name: string | null;
  price: number | null;
  /** Every route with its own whole price, cheapest first. */
  collection_routes: readonly RouteOffer[];
  collection_fee_note: string | null;
  biomarker_count: number | null;
  count_label?: string | null;
  turnaround_days_text: string | null;
  sample_type: string | null;
  url: string | null;
  price_checked_at: string | null;
}

/**
 * The sample each route takes, so a clinic price never says finger-prick. A
 * kit's sample is read from the kit's own label, which comes from the listing's
 * words. The listing's token "multiple" does not say what the kit takes: 63
 * Medichecks tests that state only "Blood" read "Finger-prick" here while their
 * cards said "At-home kit".
 */
function sampleFor(offer: RouteOffer): string {
  if (offer.route !== "home_kit") return "Venous blood draw";
  if (/finger-prick/i.test(offer.label)) return "Finger-prick";
  const named = /\(([^()]+)\)/.exec(offer.label)?.[1];
  return named
    ? named.charAt(0).toUpperCase() + named.slice(1)
    : COLLECTION_NOT_STATED;
}

/** "Results in 3 working days (estimated)" reads as "3 working days (estimated)". */
export function turnaroundLabel(text: string | null): string {
  const trimmed = (displayTurnaround(text) ?? "")
    .replace(/^results\s+(?:in|typically within)\s+/i, "")
    .trim();
  if (!trimmed) return TURNAROUND_NOT_STATED;
  const lower = trimmed.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

const byTotal = (a: HubTestRow, b: HubTestRow) =>
  a.total - b.total ||
  a.provider.localeCompare(b.provider, "en-GB") ||
  a.testName.localeCompare(b.testName, "en-GB");

/** A row the tables can show, plus what the summary needs to know about it. */
interface Candidate extends HubTestRow {
  checkedAt: string | null;
  feeNote: string | null;
}

/** A listed test, and its cheapest price that covers taking the sample. */
interface ListedTest {
  providerId: string;
  provider: string;
  testName: string;
  biomarkerCount: number | null;
  allIn: Candidate | null;
}

function toListedTest(row: HubViewRow): ListedTest | null {
  const providerId = normalizeProviderId(row.provider_id ?? "");
  const testName = row.test_name?.replace(/\s+/g, " ").trim();
  const { price } = row;
  if (
    !row.id ||
    !row.url ||
    !testName ||
    price == null ||
    price <= 0 ||
    !BLOOD_SAMPLE_TYPES.includes(row.sample_type ?? "") ||
    !Object.prototype.hasOwnProperty.call(PROVIDER_NAMES, providerId)
  )
    return null;
  const provider = PROVIDER_NAMES[providerId];
  const biomarkerCount =
    row.biomarker_count && row.biomarker_count > 0 ? row.biomarker_count : null;
  const offer = row.collection_routes.find(
    (route) => route.cost !== "not_included" && route.total != null,
  );
  const allIn: Candidate | null =
    offer?.total == null
      ? null
      : {
          id: row.id,
          providerId,
          provider,
          testName,
          biomarkerCount,
          // Only when a bare number would misstate it.
          ...(row.count_label ? { countLabel: row.count_label } : {}),
          total: offer.total,
          isFrom: offer.cost === "from",
          priceNote: routeNote(offer, price),
          sample: sampleFor(offer),
          collection: routeShortLabel(offer),
          turnaround: turnaroundLabel(row.turnaround_days_text),
          href: `/provider/${providerId}/tests/${row.id}`,
          checkedAt: row.price_checked_at,
          // The note describes the provider's cheapest route only.
          feeNote:
            offer === row.collection_routes[0]
              ? row.collection_fee_note?.trim() || null
              : null,
        };
  return { providerId, provider, testName, biomarkerCount, allIn };
}

const matchesGroup = (spec: GroupSpec, row: ListedTest): boolean => {
  const count = row.biomarkerCount;
  if (!spec.match.test(row.testName)) return false;
  if (spec.exclude?.test(row.testName)) return false;
  if (spec.minBiomarkers != null && (count ?? 0) < spec.minBiomarkers)
    return false;
  if (
    spec.maxBiomarkers != null &&
    (count == null || count > spec.maxBiomarkers)
  )
    return false;
  return true;
};

/** Builds the hub from view rows. Exported for tests. */
export function summariseHub(
  candidates: readonly HubViewRow[],
  allProviderIds: readonly (string | null)[],
  specs: readonly GroupSpec[] = HUB_GROUPS,
): BloodTestsHub {
  const rows = candidates
    .map(toListedTest)
    .filter((row): row is ListedTest => row !== null);

  const shown: Candidate[] = [];
  const groups = specs.flatMap((spec): HubGroup[] => {
    const cheapestPerProvider = new Map<string, Candidate>();
    // Providers with a matching test but no price that covers the blood draw.
    const notAllIn = new Map<string, string>();
    for (const row of rows) {
      if (!matchesGroup(spec, row)) continue;
      if (!row.allIn) {
        notAllIn.set(row.providerId, row.provider);
        continue;
      }
      const current = cheapestPerProvider.get(row.providerId);
      if (!current || byTotal(row.allIn, current) < 0)
        cheapestPerProvider.set(row.providerId, row.allIn);
    }
    const chosen = [...cheapestPerProvider.values()]
      .sort(byTotal)
      .slice(0, ROWS_PER_GROUP);
    // A comparison needs at least two providers.
    if (chosen.length < 2) return [];
    shown.push(...chosen);
    // Named only when the provider has no all-in test in this table.
    const leftOut = [...notAllIn]
      .filter(([providerId]) => !cheapestPerProvider.has(providerId))
      .map(([, name]) => name)
      .sort((a, b) => a.localeCompare(b, "en-GB"));
    return [
      {
        key: spec.key,
        title: spec.title,
        rule: spec.rule,
        links: spec.links,
        rows: chosen.map(
          ({ checkedAt: _checked, feeNote: _note, ...row }) => row,
        ),
        leftOut,
      },
    ];
  });

  const checks = shown
    .map((row) => row.checkedAt)
    .filter((at): at is string => !!at && !Number.isNaN(Date.parse(at)))
    .sort((a, b) => Date.parse(a) - Date.parse(b));

  const feeNotes = new Map<string, ProviderFeeNote>();
  for (const row of [...shown].sort((a, b) =>
    a.provider.localeCompare(b.provider, "en-GB"),
  )) {
    if (row.feeNote && !feeNotes.has(row.feeNote))
      feeNotes.set(row.feeNote, { provider: row.provider, note: row.feeNote });
  }

  const providers = new Set(
    allProviderIds
      .map((id) => normalizeProviderId(id ?? ""))
      .filter((id) => Object.prototype.hasOwnProperty.call(PROVIDER_NAMES, id)),
  );

  return {
    totalTests: allProviderIds.length,
    providerCount: providers.size,
    checkedFrom: checks[0] ?? null,
    checkedTo: checks[checks.length - 1] ?? null,
    groups,
    feeNotes: [...feeNotes.values()],
  };
}

const nameFilter = (specs: readonly GroupSpec[]) =>
  [...new Set(specs.flatMap((spec) => spec.fragments))]
    .map((fragment) => `test_name.ilike.%${fragment}%`)
    .join(",");

/** Live, priced, standalone blood tests whose name can match a table. */
async function readCandidates(
  specs: readonly GroupSpec[],
): Promise<HubViewRow[]> {
  const rows = await allRows<HubListingRow>((from, to) =>
    supabase
      .from("unified_provider_tests")
      .select(ROW_COLUMNS)
      .not("url", "is", null)
      .not("is_addon", "is", true)
      .in("sample_type", [...BLOOD_SAMPLE_TYPES])
      .gt("total_expected_cost", 0)
      .or(nameFilter(specs))
      .order("id", { ascending: true })
      .range(from, to),
  );
  // A sold-out test is never a provider's cheapest: nobody can buy it today.
  return withoutSoldOut(await priceRows(rows));
}

/** The tables of a guide, by the hub's own rules. */
export type PriceTables = Pick<
  BloodTestsHub,
  "groups" | "checkedFrom" | "checkedTo"
>;

async function loadPriceTables(
  specs: readonly GroupSpec[],
): Promise<PriceTables> {
  const { groups, checkedFrom, checkedTo } = summariseHub(
    await readCandidates(specs),
    [],
    specs,
  );
  return { groups, checkedFrom, checkedTo };
}

async function loadHub(): Promise<BloodTestsHub> {
  // Both reads use the same filters.
  const [counted, candidates] = await Promise.all([
    allRows<{ provider_id: string | null }>((from, to) =>
      supabase
        .from("unified_provider_tests")
        .select("provider_id")
        .not("url", "is", null)
        .not("is_addon", "is", true)
        .in("sample_type", [...BLOOD_SAMPLE_TYPES])
        .gt("total_expected_cost", 0)
        .order("id", { ascending: true })
        .range(from, to),
    ),
    readCandidates(HUB_GROUPS),
  ]);
  const hub = summariseHub(
    candidates,
    counted.map((row) => row.provider_id),
  );
  // An empty catalogue is an outage, not a result: fail so the page is not
  // cached and the route shows its "temporarily unavailable" state.
  if (hub.groups.length === 0) throw new Error("Blood test catalogue is empty");
  return hub;
}

export const bloodTestsHubQueryOptions = queryOptions({
  queryKey: ["blood-tests-hub"],
  queryFn: () =>
    publicCatalogueRead("blood-tests-hub-v4", loadHub, { shared: true }),
  staleTime: 5 * 60 * 1000,
});

/** The ferritin guide's two tables. */
export const ferritinPricesQueryOptions = queryOptions({
  queryKey: ["price-tables", "ferritin"],
  queryFn: () =>
    publicCatalogueRead(
      "price-tables-ferritin-v2",
      async () => {
        const tables = await loadPriceTables(FERRITIN_GROUPS);
        // No table at all is an outage, as it is on the hub.
        if (tables.groups.length === 0)
          throw new Error("No ferritin or iron test is listed");
        return tables;
      },
      { shared: true },
    ),
  staleTime: 5 * 60 * 1000,
});
