import type { UniversalTestData } from "@/components/cards/UniversalTestCard";
import type { AtHomeTest } from "@/hooks/queries/useAtHomeTests";
import type { ProviderTestCardData } from "@/components/providers/ProviderTestCard";
import type { CategoryTestItem } from "@/components/category/CategoryPageLayout";
import type { CollectionVariant } from "@/lib/collectionVariants";
import { categoryMenuIconFor } from "@/components/header/menuIcons";
import { mentionsHomeSample } from "@/lib/sampleType";
import { isTestAddon } from "@/lib/test-addon-status";

const resolvedCategoryColor = (category?: string | null): string =>
  categoryMenuIconFor(category).color;

/** Fallbacks only for inputs without real home/clinic flags. */
const textSuggestsHome = (text?: string | null): boolean =>
  /home|finger|kit|saliva|stool|nail|capillary|quick\s?draw|urine|swab/i.test(
    text ?? "",
  ) || mentionsHomeSample(text);
const textSuggestsClinic = (text?: string | null): boolean =>
  /clinic|venous|in-person/i.test(text ?? "");

/** Adapter: AtHomeTest (provider_tests row) → UniversalTestData */
export function fromAtHomeTest(t: AtHomeTest): UniversalTestData {
  return {
    id: t.id,
    provider_id: t.provider_id,
    test_name: t.test_name,
    category: "At Home Test Kits",
    category_color: resolvedCategoryColor("At Home Test Kits"),
    description: t.description,
    price: t.price,
    turnaround_days_text: t.turnaround_days_text,
    sample_type: t.sample_type,
    biomarker_count: t.biomarker_count,
    biomarkers_list: t.biomarkers_list,
    symptoms: t.symptoms,
    who_should_test: t.who_should_test,
    url: t.url,
    image_url: t.image_url,
    is_popular: t.is_popular,
    home_kit_available: t.home_kit_available,
    clinic_visit_available: t.clinic_visit_available,
    collection_options: t.collection_options,
    total_expected_cost: t.total_expected_cost,
    collection_fee_type: t.collection_fee_type,
    collection_fee_amount: t.collection_fee_amount,
    home_phlebotomy_cost: t.home_phlebotomy_cost,
    is_addon: isTestAddon(t),
    url_verified: t.url_verified,
  };
}

/** A provider_tests row as returned by the catalogue search. */
export interface SearchTestRow {
  id: string;
  provider_id: string;
  test_name: string;
  category: string | null;
  canonical_category: string | null;
  description: string | null;
  biomarkers_list: { value: string }[] | string[] | null;
  biomarker_count: number | null;
  price: number | null;
  url: string | null;
  url_verified: boolean | null;
  image_url: string | null;
  sample_type: string | null;
  turnaround_days_text: string | null;
  home_kit_available: boolean | null;
  clinic_visit_available: boolean | null;
  is_addon: boolean | null;
  purchase_notes?: string | null;
  source_section_label?: string | null;
  collection_options: Record<string, unknown> | null;
  home_phlebotomy_cost: number | null;
}

/** Adapter: search result row → UniversalTestData */
export function fromSearchRow(t: SearchTestRow): UniversalTestData {
  return {
    id: t.id,
    provider_id: t.provider_id,
    test_name: t.test_name,
    category: t.category,
    category_color: resolvedCategoryColor(t.category),
    description: t.description,
    price: t.price,
    turnaround_days_text: t.turnaround_days_text,
    sample_type: t.sample_type,
    biomarker_count: t.biomarker_count,
    biomarkers_list: t.biomarkers_list,
    url: t.url,
    image_url: t.image_url,
    home_kit_available: t.home_kit_available ?? false,
    clinic_visit_available: t.clinic_visit_available ?? false,
    collection_options: t.collection_options,
    home_phlebotomy_cost: t.home_phlebotomy_cost,
    is_addon: isTestAddon(t),
    purchase_notes: t.purchase_notes ?? null,
    url_verified: t.url_verified,
  };
}

/** Adapter: ProviderTestCardData → UniversalTestData */
export function fromProviderTest(t: ProviderTestCardData): UniversalTestData {
  return {
    id: t.id,
    provider_id: t.provider_id,
    test_name: t.test_name,
    category: t.category,
    category_color: t.categoryColor ?? resolvedCategoryColor(t.category),
    description: t.description,
    price: t.price ?? t.base_price ?? null,
    turnaround_days_text: t.turnaround_days_text,
    sample_type: t.sample_type,
    collection_method: t.collection_method,
    measurement_type: t.measurement_type,
    who_should_test: t.who_should_test,
    biomarker_count: t.biomarker_count,
    biomarkers_list: t.biomarkers_list as
      string[] | { value: string }[] | undefined,
    url: t.url,
    image_url: t.image_url ?? null,
    is_popular: !!t.is_popular,
    home_kit_available: t.home_kit_available ?? undefined,
    clinic_visit_available: t.clinic_visit_available ?? undefined,
    collection_options: t.collection_options,
    total_expected_cost: t.total_expected_cost,
    collection_fee_type: t.collection_fee_type,
    collection_fee_amount: t.collection_fee_amount,
    home_phlebotomy_cost: t.home_phlebotomy_cost,
    is_addon: isTestAddon(t),
    purchase_notes: t.purchase_notes ?? null,
    url_verified: t.url_verified,
  };
}

/** Adapter: Medichecks card props → UniversalTestData */
export function fromMedichecksTest(t: {
  id: string;
  testName: string;
  description: string | null;
  tagline?: string | null;
  isNew?: boolean;
  turnaroundDays?: number | null;
  biomarkerCount: number | null;
  price: number | null;
  sampleType: string | null;
  slug: string;
  imageUrl?: string | null;
}): UniversalTestData {
  return {
    id: t.id,
    provider_id: "medichecks",
    test_name: t.testName,
    category: "General Wellness",
    category_color: resolvedCategoryColor("General Wellness"),
    description: t.description,
    price: t.price,
    turnaround_days_text: t.turnaroundDays
      ? `${t.turnaroundDays} working days`
      : null,
    sample_type: t.sampleType,
    biomarker_count: t.biomarkerCount,
    url: `/medichecks/${t.slug}`,
    image_url: t.imageUrl ?? null,
    is_popular: !!t.isNew,
    home_kit_available: true,
  };
}

/** Adapter: CategoryPageLayout's CategoryTestItem → UniversalTestData */
export function fromCategoryTestItem(t: CategoryTestItem): UniversalTestData {
  return {
    id: String(t.id),
    provider_id:
      t.providerId || (t.provider || "").toLowerCase().replace(/\s+/g, "-"),
    test_name: t.title,
    category: t.tag,
    category_color: t.badgeColor || resolvedCategoryColor(t.tag),
    description: t.desc,
    price: t.priceNum,
    turnaround_days_text: t.turnaround,
    sample_type: t.collection ?? null,
    biomarker_count: t.biomarkerCount,
    biomarkers_list: (t.biomarkers || []).map((v) => ({ value: v })),
    url: t.url,
    image_url: t.imageUrl ?? null,
    is_popular: !!t.popular,
    home_kit_available: t.homeKitAvailable ?? textSuggestsHome(t.collection),
    clinic_visit_available:
      t.clinicVisitAvailable ?? textSuggestsClinic(t.collection),
    is_addon: !!t.isAddon,
    purchase_notes: t.purchaseNotes ?? null,
    route_variant: t.routeVariant ?? null,
    url_verified: t.url_verified ?? null,
  };
}

/** Generic shim for the legacy UnifiedTestCard prop bag */
export interface LegacyUnifiedProps {
  category: string;
  name: string;
  description: string;
  biomarkers: number;
  results: string;
  collection: string;
  /** null/undefined means genuinely unpriced — never defaulted to 0 here. */
  price: number | null;
  markers?: string[];
  provider: string;
  url?: string;
  testDetails?: ProviderTestCardData;
  badge?: string;
  categoryColor?: string;
  routeVariant?: CollectionVariant | null;
  homeKitAvailable?: boolean | null;
  clinicVisitAvailable?: boolean | null;
}

export function fromLegacyUnified(p: LegacyUnifiedProps): UniversalTestData {
  const fromDetails = p.testDetails ? fromProviderTest(p.testDetails) : null;
  return {
    id: fromDetails?.id ?? `${p.provider}-${p.name}`,
    provider_id:
      fromDetails?.provider_id ??
      (p.provider || "").toLowerCase().replace(/\s+/g, "-"),
    test_name: p.name,
    category: p.category,
    category_color:
      p.categoryColor ??
      fromDetails?.category_color ??
      resolvedCategoryColor(p.category),
    description: p.description || fromDetails?.description || null,
    price: p.price,
    turnaround_days_text: p.results,
    sample_type: fromDetails?.sample_type ?? p.collection,
    collection_method: fromDetails?.collection_method ?? null,
    measurement_type: fromDetails?.measurement_type ?? null,
    who_should_test: fromDetails?.who_should_test ?? null,
    biomarker_count: fromDetails?.biomarker_count ?? p.biomarkers,
    biomarkers_list:
      (p.markers && p.markers.length > 0
        ? p.markers.map((v) => ({ value: v }))
        : fromDetails?.biomarkers_list) ?? [],
    url: p.url ?? fromDetails?.url ?? null,
    image_url: fromDetails?.image_url ?? null,
    is_popular: /popular/i.test(p.badge || ""),
    home_kit_available:
      p.homeKitAvailable ??
      p.testDetails?.home_kit_available ??
      textSuggestsHome(p.collection),
    clinic_visit_available:
      p.clinicVisitAvailable ??
      p.testDetails?.clinic_visit_available ??
      textSuggestsClinic(p.collection),
    collection_options: fromDetails?.collection_options,
    is_addon: fromDetails?.is_addon ?? false,
    purchase_notes: fromDetails?.purchase_notes ?? null,
    route_variant: p.routeVariant ?? null,
    url_verified: fromDetails?.url_verified ?? null,
  };
}
