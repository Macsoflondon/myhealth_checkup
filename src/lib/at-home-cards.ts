import type { CategoryTestItem } from "@/components/category/CategoryPageLayout";
import { categoryMenuIconFor } from "@/components/header/menuIcons";
import { findAtHomeSection } from "@/config/atHomeSections";
import type { AtHomeTest } from "@/hooks/queries/useAtHomeTests";
import { priceHeadline } from "@/lib/collection-routes";
import { homeKitFirst } from "@/lib/collectionVariants";
import { turnaroundSortDays } from "@/lib/resolve-test-fields";

const toCategoryTestItem = (test: AtHomeTest): CategoryTestItem => {
  // This page is about home kits, so the kit price leads.
  const routes = homeKitFirst(test.collection_routes);
  const headline = priceHeadline({ ...test, collection_routes: routes });
  return {
    id: test.id,
    providerId: test.provider_id,
    popular: test.is_popular,
    badgeColor: categoryMenuIconFor("At Home Test Kits").color,
    provider: test.provider_id,
    testPrice: test.price,
    routes,
    priceNum: headline.amount,
    price: `${headline.text} (${headline.shortLabel})`,
    turnaround: test.turnaround_days_text || null,
    turnaroundDays: turnaroundSortDays(test.turnaround_days_text),
    biomarkerCount: test.biomarker_count || null,
    countLabel: test.count_label ?? null,
    title: test.test_name,
    // Read apart, for the cards on screen.
    desc: undefined,
    detailsDeferred: true,
    biomarkers: [],
    category: test.category || test.canonical_category || null,
    collection: test.sample_type || null,
    url_verified: test.url_verified,
    url: test.url || undefined,
    imageUrl: test.image_url || undefined,
    homeKitAvailable: test.home_kit_available,
    clinicVisitAvailable: test.clinic_visit_available,
    inStock: test.in_stock,
  } satisfies CategoryTestItem;
};

/**
 * The cards of /at-home-tests, or of one of its sections. The page and the
 * route's loader both ask here, so the loader reads the details of the very
 * cards the page opens with.
 */
export function atHomeCards(
  tests: readonly AtHomeTest[],
  subcategory: string | null,
): CategoryTestItem[] {
  const section = findAtHomeSection(subcategory);
  return tests
    .filter(
      (test) =>
        !section || section.categories.includes(test.canonical_category ?? ""),
    )
    .map(toCategoryTestItem);
}
