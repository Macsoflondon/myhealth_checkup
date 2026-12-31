import { normaliseMedicalAcronyms } from "@/lib/medical-acronyms";
import type { ProviderTestCardData } from "@/components/providers/ProviderTestCard";
import type { UnifiedTestCardProps } from "@/components/cards/UnifiedTestCard";

/**
 * Strip trailing marketing noise from a provider test name.
 * Only removes known marketing suffixes — never truncates at the first dash,
 * which would silently mangle legitimate names such as
 * "TruCheck™ - Early Cancer Screening Blood Test".
 */
const cleanTestName = (raw: string): string =>
  normaliseMedicalAcronyms(raw)
    .replace(/\s*\|\s*Book Online today.*$/i, "")
    .replace(/\s*\|\s*Lola Health.*$/i, "")
    .replace(/\s*[—–-]\s*\d+\s*Biomarkers?.*$/i, "")
    .replace(/\s*[—–-]\s*A Comprehensive Blood Test.*$/i, "")
    .replace(/\s+for Enhanced Health$/i, "")
    .replace(/\s+Blood Test$/i, "")
    .trim();

/** Caller-supplied fields that aren't derivable from `ProviderTestCardData`. */
export interface UnifiedCardOverrides {
  provider: string;
  rating?: number;
  reviews?: number;
  category?: string;
  categoryColor?: string;
  description?: string;
  results?: string;
  collection?: string;
  badge?: string;
  ctaLabel?: string;
  onCtaClick?: UnifiedTestCardProps["onCtaClick"];
  compareSelected?: boolean;
  onCompareToggle?: UnifiedTestCardProps["onCompareToggle"];
  className?: string;
}

/**
 * Map a `ProviderTestCardData` into a fully-formed `UnifiedTestCardProps`.
 * Caller supplies what can't be derived (provider name + rating/reviews)
 * and may override any derived field.
 */
export function toUnifiedCardProps(
  test: ProviderTestCardData,
  overrides: UnifiedCardOverrides,
): UnifiedTestCardProps {
  return {
    category: test.category ?? null,
    categoryColor: test.categoryColor ?? undefined,
    // The stored name, as every other list passes it: pictures, the exclusion
    // rule, the compare tray and the details all look it up. The tidied one is
    // the card's heading only.
    name: test.test_name,
    headline: cleanTestName(test.test_name),
    description: test.description ?? "",
    biomarkers: test.biomarker_count ?? null,
    results: test.turnaround_days_text ?? null,
    collection: test.sample_type ?? null,
    homeKitAvailable: test.home_kit_available ?? null,
    clinicVisitAvailable: test.clinic_visit_available ?? null,

    // A genuinely unpriced test must reach UniversalTestCard as null so it
    // says so. Defaulting to 0 here once made it display the false "£0.00".
    price: test.price ?? null,
    routes: test.collection_routes,
    markers: test.markers ?? [],
    url: test.url ?? undefined,
    testDetails: test,
    ...overrides,
  };
}
