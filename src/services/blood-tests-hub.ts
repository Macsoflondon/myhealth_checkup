import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { publicCatalogueRead } from "./public-catalogue-memo";
import { PROVIDER_NAMES, normalizeProviderId } from "@/constants/providers";
import { formatFeeAmount } from "@/lib/comparisonFormat";

/**
 * Data for the /tests/blood-tests hub (content plan hub model, 23/12/2026).
 *
 * Prices come from the unified_provider_tests view, the site's single source
 * of all-in prices. Each table compares one kind of test like for like: the
 * lowest-priced matching test from each provider, cheapest first. Ordering is
 * by price only, so no provider can pay for a higher place. Only prices that
 * include the blood draw are ranked: a provider whose matching tests all leave
 * the draw to the buyer, or charge a fee that varies, is named under the
 * table instead (23/12/2026, from review of #98).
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
  /** All-in price: the test plus the fees every buyer pays. */
  total: number;
  /** How the all-in price breaks down, or what it leaves out. */
  priceNote: string | null;
  /** False when the buyer arranges the blood draw or the fee varies. */
  priceIsAllIn: boolean;
  sample: string;
  /** Where the sample is taken: home kit, clinic or both. */
  collection: string;
  turnaround: string;
  href: string;
}

export interface HubGroupLink {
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
   * Providers with matching tests whose prices all leave out the blood draw.
   * They are named under the table, not ranked against all-in prices.
   */
  leftOut: string[];
}

export interface ProviderFeeNote {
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
export const BLOOD_SAMPLE_TYPES: readonly string[] = [
  "venous",
  "finger_prick",
  "capillary",
  "multiple",
];

const ROWS_PER_GROUP = 5;

interface GroupSpec {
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
  "id, provider_id, test_name, price, total_expected_cost, collection_fee_type, collection_fee_note, clinical_review_type, clinical_review_fee, biomarker_count, turnaround_days_text, sample_type, home_kit_available, clinic_visit_available, url, price_checked_at";

export interface HubViewRow {
  id: string;
  provider_id: string | null;
  test_name: string | null;
  price: number | string | null;
  total_expected_cost: number | string | null;
  collection_fee_type: string | null;
  collection_fee_note: string | null;
  clinical_review_type: string | null;
  clinical_review_fee: number | string | null;
  biomarker_count: number | null;
  turnaround_days_text: string | null;
  sample_type: string | null;
  home_kit_available: boolean | null;
  clinic_visit_available: boolean | null;
  url: string | null;
  price_checked_at: string | null;
}

const toNumber = (value: unknown): number | null => {
  const n =
    typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};

const roundPence = (n: number) => Math.round(n * 100) / 100;

const SAMPLE_LABELS: Record<string, string> = {
  finger_prick: "Finger-prick",
  capillary: "Capillary (home device)",
  venous: "Venous blood draw",
  multiple: "Finger-prick or venous",
};

export const sampleLabel = (sampleType: string | null): string =>
  (sampleType && SAMPLE_LABELS[sampleType]) || "Not stated";

/** Same routes as the listing cards: home kit, clinic, both, or not stated. */
export function collectionLabel(
  homeKit: boolean | null,
  clinic: boolean | null,
): string {
  if (homeKit && clinic) return "Home kit or clinic";
  if (homeKit) return "Home kit";
  if (clinic) return "Clinic";
  return "Not stated";
}

/** "Results in 3 working days (estimated)" reads as "3 working days (estimated)". */
export function turnaroundLabel(text: string | null): string {
  const trimmed = (text ?? "")
    .replace(/^results\s+(?:in|typically within)\s+/i, "")
    .trim();
  if (!trimmed) return "Not stated";
  const lower = trimmed.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/** Review types whose fee the view adds to the all-in price. */
const PAID_REVIEW_TYPES = new Set([
  "included",
  "gp_included",
  "consultant_included",
  "clinician_included",
]);

/** One line under the all-in price that shows how it is made up. */
export function priceNote(row: HubViewRow, total: number): string | null {
  const price = toNumber(row.price);
  if (row.collection_fee_type === "self_arranged")
    return "Blood draw not included";
  if (row.collection_fee_type === "varies")
    return "Collection fee varies by location";
  if (price == null || total - price < 0.005) return null;
  const review =
    row.clinical_review_type && PAID_REVIEW_TYPES.has(row.clinical_review_type)
      ? (toNumber(row.clinical_review_fee) ?? 0)
      : 0;
  const fees = roundPence(total - price - review);
  const parts = [`${formatFeeAmount(price)} test`];
  // "fee", not "collection": for some home kits the fee is postage.
  if (fees > 0) parts.push(`${formatFeeAmount(fees)} fee`);
  if (review > 0) parts.push(`${formatFeeAmount(review)} doctor's review`);
  return parts.join(" + ");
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

function toCandidate(row: HubViewRow): Candidate | null {
  const providerId = normalizeProviderId(row.provider_id ?? "");
  const total = toNumber(row.total_expected_cost);
  const testName = row.test_name?.replace(/\s+/g, " ").trim();
  if (
    !row.id ||
    !row.url ||
    !testName ||
    total == null ||
    total <= 0 ||
    !BLOOD_SAMPLE_TYPES.includes(row.sample_type ?? "") ||
    !Object.prototype.hasOwnProperty.call(PROVIDER_NAMES, providerId)
  )
    return null;
  return {
    id: row.id,
    providerId,
    provider: PROVIDER_NAMES[providerId],
    testName,
    biomarkerCount:
      row.biomarker_count && row.biomarker_count > 0
        ? row.biomarker_count
        : null,
    total,
    priceNote: priceNote(row, total),
    priceIsAllIn:
      row.collection_fee_type !== "self_arranged" &&
      row.collection_fee_type !== "varies",
    sample: sampleLabel(row.sample_type),
    collection: collectionLabel(
      row.home_kit_available,
      row.clinic_visit_available,
    ),
    turnaround: turnaroundLabel(row.turnaround_days_text),
    href: `/provider/${providerId}/tests/${row.id}`,
    checkedAt: row.price_checked_at,
    feeNote: row.collection_fee_note?.trim() || null,
  };
}

const matchesGroup = (spec: GroupSpec, row: Candidate): boolean => {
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
): BloodTestsHub {
  const rows = candidates
    .map(toCandidate)
    .filter((row): row is Candidate => row !== null);

  const shown: Candidate[] = [];
  const groups = HUB_GROUPS.flatMap((spec): HubGroup[] => {
    const cheapestPerProvider = new Map<string, Candidate>();
    // Providers with a matching test whose price leaves out the blood draw.
    const notAllIn = new Map<string, string>();
    for (const row of rows) {
      if (!matchesGroup(spec, row)) continue;
      if (!row.priceIsAllIn) {
        notAllIn.set(row.providerId, row.provider);
        continue;
      }
      const current = cheapestPerProvider.get(row.providerId);
      if (!current || byTotal(row, current) < 0)
        cheapestPerProvider.set(row.providerId, row);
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

const NAME_FILTER = [...new Set(HUB_GROUPS.flatMap((spec) => spec.fragments))]
  .map((fragment) => `test_name.ilike.%${fragment}%`)
  .join(",");

async function loadHub(): Promise<BloodTestsHub> {
  // Both reads use the same filters: live, priced, standalone blood tests.
  const [counted, candidates] = await Promise.all([
    supabase
      .from("unified_provider_tests")
      .select("provider_id")
      .not("url", "is", null)
      .not("is_addon", "is", true)
      .in("sample_type", [...BLOOD_SAMPLE_TYPES])
      .gt("total_expected_cost", 0)
      .range(0, 4999),
    supabase
      .from("unified_provider_tests")
      .select(ROW_COLUMNS)
      .not("url", "is", null)
      .not("is_addon", "is", true)
      .in("sample_type", [...BLOOD_SAMPLE_TYPES])
      .gt("total_expected_cost", 0)
      .or(NAME_FILTER)
      .range(0, 1999),
  ]);
  if (counted.error) throw counted.error;
  if (candidates.error) throw candidates.error;
  const hub = summariseHub(
    (candidates.data ?? []) as unknown as HubViewRow[],
    (counted.data ?? []).map((row) => row.provider_id),
  );
  // An empty catalogue is an outage, not a result: fail so the page is not
  // cached and the route shows its "temporarily unavailable" state.
  if (hub.groups.length === 0) throw new Error("Blood test catalogue is empty");
  return hub;
}

export const bloodTestsHubQueryOptions = queryOptions({
  queryKey: ["blood-tests-hub"],
  queryFn: () =>
    publicCatalogueRead("blood-tests-hub-v1", loadHub, { shared: true }),
  staleTime: 5 * 60 * 1000,
});
