import { queryOptions } from "@tanstack/react-query";
import { viewCategory } from "@/constants/categories";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import {
  describeBiomarkers,
  displayTurnaround,
} from "@/lib/resolve-test-fields";
import {
  trackedClickHref,
  verifiedProviderUrl,
} from "@/lib/affiliate/click-redirect";
import { getProviderDisplayName } from "@/utils/providerRoutes";
import { allRows } from "../../supabase/functions/_shared/all-rows";
import { fetchReviewFacts } from "@/services/review-facts";
import { withoutSoldOut } from "@/services/sold-out-tests";
import {
  otherRoutes,
  priceHeadline,
  routeSummary,
  type PriceHeadline,
  type RouteOffer,
} from "@/lib/collection-routes";
import { clinicalReviewFact } from "@/lib/clinical-review";
import { priceRows } from "@/lib/viewPricing";

export type EducationalPanel =
  | "general-health"
  | "male-hormones"
  | "female-hormones"
  | "well-woman"
  | "iron-profile"
  | "vitamin-d"
  | "lipid-profile";
export type CatalogueRow =
  Database["public"]["Views"]["unified_provider_tests"]["Row"];

/** A catalogue row with every collection route priced. */
export type PricedCatalogueRow = CatalogueRow & {
  /** Whether the provider's page states a review. Null when it says neither. */
  gp_review_included?: boolean | null;
  collection_routes: readonly RouteOffer[];
  count_label?: string | null;
};

export interface EducationalProvider {
  id: string;
  providerId: string;
  name: string;
  testName: string;
  /** The cheapest collection route with its whole price. */
  headline: PriceHeadline;
  /** Every other route the provider sells. */
  otherRoutes: readonly RouteOffer[];
  testPrice: number | null;
  turnaround: string;
  biomarkers: number | null;
  /** The provider's own words for its count, such as "Up to 150 biomarkers". */
  countLabel?: string | null;
  biomarkerNames: string[];
  collection: string;
  checkedAt: string | null;
  /** What the provider states about a clinician's review, or null. */
  review: string | null;
  bookingUrl: string;
}

function catalogueMarkerNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown) => {
    if (typeof entry === "string") return [entry];
    if (
      entry &&
      typeof entry === "object" &&
      "value" in entry &&
      typeof entry.value === "string"
    )
      return [entry.value];
    return [];
  });
}

export function matchesEducationalPanel(
  row: Pick<CatalogueRow, "test_name" | "category_primary" | "biomarkers_list">,
  panel: EducationalPanel,
): boolean {
  const name = (row.test_name ?? "").toLowerCase().replace(/[’']/g, "");
  const category = (row.category_primary ?? "").toLowerCase();
  const markers = catalogueMarkerNames(row.biomarkers_list);
  switch (panel) {
    case "general-health":
      return (
        /general[- ]health|full[- ]body|wellness|wellbeing|well[- ](?:man|woman)/.test(
          name,
        ) ||
        (!/liver|kidney|thyroid|iron|cholesterol|diabetes|vitamin|hormone|allergy/.test(
          name,
        ) &&
          (/health[- ](?:check|panel|profile)/.test(name) ||
            /general-health|general wellness/.test(category)))
      );
    case "male-hormones":
      return (
        /(?:male|mens?|testosterone).*hormone|hormone.*(?:male|mens?)/.test(
          name,
        ) &&
        !/female|women/.test(name) &&
        markers.some((marker) => /testosterone/i.test(marker))
      );
    case "female-hormones":
    case "well-woman":
      return /(?:female|womens?).*hormone|hormone.*(?:female|womens?)|well[- ]woman/.test(
        name,
      );
    case "iron-profile":
      return (
        markers.some((marker) => /\bferritin\b/i.test(marker)) &&
        markers.some((marker) =>
          /^(?:serum\s+)?iron(?:\s*\([^)]*\))?$/i.test(marker.trim()),
        )
      );
    case "vitamin-d":
      return markers.some((marker) =>
        /vitamin\s*d\b|25[-\s]*(?:oh|hydroxy)|25[-\s]*hydroxyvitamin/i.test(
          marker,
        ),
      );
    case "lipid-profile":
      return /cholesterol|lipid/.test(name);
  }
}

export function formatCatalogueMoney(value: number | null): string {
  // A price of 0 is a missing one: no listed test is free.
  return value === null || !(value > 0)
    ? "Not stated"
    : new Intl.NumberFormat("en-GB", {
        style: "currency",
        currency: "GBP",
      }).format(value);
}

/** Words only for a review that is stated: included, or offered at a fee. */
function reviewText(row: PricedCatalogueRow): string | null {
  const fact = clinicalReviewFact(row);
  if (!fact) return null;
  if (fact.included) return "Clinical review included";
  return fact.fee === null
    ? null
    : `Clinical review: ${formatCatalogueMoney(fact.fee)} more`;
}

/**
 * Rows with what each provider's page states about a review. When it cannot
 * be read, the rows keep no review facts at all: a stored type could then
 * hide a provider's own "no review".
 */
async function withReviewFacts(
  rows: readonly PricedCatalogueRow[],
): Promise<PricedCatalogueRow[]> {
  const stated = await fetchReviewFacts(rows.map((row) => row.id)).catch(
    () => null,
  );
  return rows.map((row) => {
    const facts = stated?.[row.id ?? ""];
    return {
      ...row,
      gp_review_included: facts?.gp_review_included ?? null,
      clinical_review_type: facts?.clinical_review_type ?? null,
      clinical_review_fee: facts ? row.clinical_review_fee : null,
    };
  });
}

export function selectEducationalProviders(
  rows: PricedCatalogueRow[],
  panel: EducationalPanel,
): EducationalProvider[] {
  const unique = [...new Map(rows.map((row) => [row.id, row])).values()];
  return unique
    .flatMap((row) => {
      if (
        !row.id ||
        !row.provider_id ||
        !row.test_name ||
        row.is_addon ||
        !matchesEducationalPanel(row, panel)
      )
        return [];
      const destination = verifiedProviderUrl(row.url, row.provider_id);
      // Catalogue product links only: homepages and category links are not bookings.
      if (
        !destination ||
        /^(?:\/|\/en-gb\/?|\/products?\/?|\/collections?\/?|\/product-category(?:\/.*)?)$/i.test(
          destination.pathname,
        )
      )
        return [];
      return [
        {
          id: row.id,
          providerId: row.provider_id,
          name: getProviderDisplayName(row.provider_id),
          testName: row.test_name,
          headline: priceHeadline(row),
          otherRoutes: otherRoutes(row),
          testPrice: row.price,
          turnaround:
            displayTurnaround(row.turnaround_days_text) ?? "Not stated",
          biomarkers: describeBiomarkers(row).count,
          countLabel: row.count_label ?? null,
          biomarkerNames: catalogueMarkerNames(row.biomarkers_list),
          collection: routeSummary(row.collection_routes) ?? "Not stated",
          checkedAt: row.price_checked_at ?? row.updated_at,
          review: reviewText(row),
          bookingUrl: trackedClickHref(row.id, "comparison", `/test/${panel}`),
        },
      ];
    })
    .sort(
      (a, b) =>
        (a.headline.amount ?? Infinity) - (b.headline.amount ?? Infinity) ||
        a.testName.localeCompare(b.testName),
    );
}

/**
 * The tests of one page. All seven pages' tests were read together, so each
 * page carried the other six pages' rows in its HTML.
 */
export const educationalPanelQuery = (panel: EducationalPanel) =>
  queryOptions({
    queryKey: ["educational-test-catalogue", panel],
    queryFn: async (): Promise<PricedCatalogueRow[]> => {
      // Projected public fields are sufficient; unused view fields are not required by selectors.
      const rows = await allRows<CatalogueRow>((from, to) =>
        supabase
          .from("unified_provider_tests")
          .select(
            "id,provider_id,test_name,category_primary,biomarkers_list,biomarker_count,price,turnaround_days_text,clinical_review_fee,price_checked_at,updated_at,url,is_addon",
          )
          .order("id")
          .range(from, to),
      );
      // Each row of a guide's comparison carries a booking link, so a test the
      // provider has sold out is left out of it.
      return withReviewFacts(
        await withoutSoldOut(
          await priceRows(
            rows.filter(
              (row) => !row.is_addon && matchesEducationalPanel(row, panel),
            ),
          ),
        ),
      );
    },
    staleTime: 5 * 60 * 1000,
  });

export function resolveSimilarCategory(
  canonicalCategory?: string | null,
  categoryIds?: string[] | null,
): string | null {
  return (
    canonicalCategory?.trim() ||
    categoryIds?.find((category) => category.trim())?.trim() ||
    null
  );
}

/** What a similar test's line shows. Its prices come from priceRows. */
const SIMILAR_COLUMNS =
  "id,provider_id,test_name,biomarker_count,biomarkers_list,is_addon,price";
/** Room for tests of the same name and sold-out ones among the cheapest. */
const SIMILAR_READ = 24;

export async function getSimilarCatalogueTests(
  category: string | null,
  currentName?: string,
  currentProvider?: string,
): Promise<PricedCatalogueRow[]> {
  if (!category) return [];
  let query = supabase
    .from("unified_provider_tests")
    .select(SIMILAR_COLUMNS)
    // Nobody can buy an add-on on its own. Until 31/12/2026 three of them
    // stood under "Compare similar tests" in nine of the 17 categories.
    .eq("is_addon", false)
    .eq("category_primary", viewCategory(category));
  if (currentProvider) query = query.neq("provider_id", currentProvider);
  const { data, error } = await query
    .order("total_expected_cost", { ascending: true })
    .order("id", { ascending: true })
    .limit(SIMILAR_READ);
  if (error) throw error;
  const others = ((data ?? []) as CatalogueRow[]).filter(
    (row) =>
      row.id && row.test_name?.toLowerCase() !== currentName?.toLowerCase(),
  );
  // A test its provider has sold out is not suggested in place of another.
  return priceRows((await withoutSoldOut(others)).slice(0, 3));
}
