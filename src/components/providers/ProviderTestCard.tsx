import type { RouteOffer } from "@/lib/collection-routes";

export interface ProviderTestCardData {
  id: string;
  provider_id: string;
  test_name: string;
  description?: string | null;
  /** The provider's price for the test alone. */
  price?: number | null;
  /** The routes this card covers, cheapest first. Null when not known. */
  collection_routes: readonly RouteOffer[] | null;
  category?: string | null;
  sample_type?: string | null;
  collection_method?: string | null;
  measurement_type?: string | null;
  who_should_test?: string | null;
  biomarker_count?: number | null;
  is_popular?: boolean | null;
  url?: string | null;
  /** provider_tests.url_verified: null = never checked, true = passed, false = last check failed. */
  url_verified?: boolean | null;
  image_url?: string | null;
  biomarkers_list?: unknown;
  home_kit_available?: boolean | null;
  clinic_visit_available?: boolean | null;
  turnaround_days_text?: string | null;
  reviews?: number | null;
  categoryColor?: string | null;
  badge?: string;
  rating?: number | null;
  markers?: string[] | null;
  compare_selected?: boolean;
  onCompareToggle?: () => void;
  is_addon?: boolean | null;
  purchase_notes?: string | null;
  /** Real accreditation flags recorded against the row's lab. */
  lab_ukas_accredited?: boolean | null;
  lab_cqc_regulated?: boolean | null;
  lab_iso15189?: boolean | null;
  /** Provider-verbatim sections captured from the provider's own test page. */
  what_is_tested?: string | null;
  preparation_notes?: string | null;
  test_limitations?: string | null;
}
