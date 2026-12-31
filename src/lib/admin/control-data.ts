/**
 * Client-safe definitions for Crux Control's Search and Export sections.
 * The column lists are the only columns an export can contain. None holds
 * personal data: no address, user agent, user id, email or phone column.
 */
export interface ExportDataset {
  label: string;
  description: string;
  columns: readonly string[];
}

export const EXPORT_DATASETS = {
  tests_master: {
    label: "Master tests",
    description:
      "Every master test, which groups the same test across providers",
    columns: [
      "id",
      "test_name",
      "test_code",
      "category",
      "subcategory",
      "description",
      "sample_type",
      "fasting_required",
      "biomarkers",
      "typical_turnaround_days",
      "popularity_score",
      "is_active",
      "created_at",
      "updated_at",
    ],
  },
  provider_tests: {
    label: "Provider tests",
    description: "Every provider's tests, including those no longer listed",
    columns: [
      "id",
      "provider_id",
      "provider_test_id",
      "test_name",
      "url",
      "is_active",
      "price",
      "base_price",
      "total_expected_cost",
      "was_price",
      "in_stock",
      "canonical_category",
      "category",
      "is_addon",
      "biomarker_count",
      "biomarkers_list",
      "biomarkers_not_stated",
      "sample_type",
      "collection_method",
      "home_kit_available",
      "clinic_visit_available",
      "home_phlebotomy_option",
      "clinic_phlebotomy_cost",
      "home_phlebotomy_cost",
      "collection_fee_type",
      "collection_fee_amount",
      "clinical_review_type",
      "clinical_review_fee",
      "turnaround_raw",
      "turnaround_days",
      "turnaround_hours",
      "turnaround_unit",
      "data_status",
      "last_validated_at",
      "scraped_at",
      "updated_at",
    ],
  },
  provider_test_mapping: {
    label: "Provider mappings",
    description: "Which master test each provider's test belongs to",
    columns: [
      "id",
      "test_master_id",
      "provider_id",
      "provider_test_id",
      "provider_test_name",
      "provider_url",
      "current_price",
      "original_price",
      "discount_percentage",
      "availability_status",
      "turnaround_time_days",
      "sample_type",
      "collection_method",
      "collection_fee_type",
      "collection_fee_amount",
      "clinical_review_type",
      "clinical_review_fee",
      "provider_test_uuid",
      "last_scraped_at",
      "updated_at",
    ],
  },
  providers: {
    label: "Providers",
    description: "Each provider's own record: name, website and areas covered",
    columns: [
      "id",
      "provider_name",
      "slug",
      "website_url",
      "supported_methods",
      "coverage_areas",
      "accreditations",
      "is_active",
      "last_scraped_at",
      "updated_at",
    ],
  },
  qualified_clicks: {
    label: "Qualified clicks",
    description:
      "Booking-link clicks with automated traffic and page sweeps left out. Page path only.",
    columns: [
      "click_id",
      "clicked_at",
      "provider_id",
      "test_id",
      "source_page",
      "placement",
      "destination_host",
    ],
  },
  scraper_alerts: {
    label: "Scraper alerts",
    description:
      "Every alert about a provider's prices or pages, open or acknowledged",
    columns: [
      "id",
      "provider_id",
      "alert_type",
      "severity",
      "message",
      "current_count",
      "previous_count",
      "expected_min",
      "acknowledged",
      "acknowledged_at",
      "created_at",
    ],
  },
} as const satisfies Record<string, ExportDataset>;

export type ExportDatasetId = keyof typeof EXPORT_DATASETS;
export const EXPORT_DATASET_IDS = Object.keys(
  EXPORT_DATASETS,
) as ExportDatasetId[];
export const EXPORT_ROW_CAP = 20_000;

export interface AdminSearchHit {
  id: string;
  title: string;
  detail: string;
}

export interface AdminSearchGroup {
  key:
    | "tests_master"
    | "provider_tests"
    | "providers"
    | "scraper_alerts"
    | "soc_incidents";
  label: string;
  /** The Crux Control section that manages these records. */
  section: string;
  sectionLabel: string;
  hits: AdminSearchHit[];
}

export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 80;
export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Escapes LIKE wildcards so the text is matched literally. */
export const likeLiteral = (text: string): string =>
  text.replace(/[\\%_]/g, (ch) => `\\${ch}`);
