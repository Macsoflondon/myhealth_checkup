import { isSafeCategorySlug } from "@/lib/category-slug";
import { supabase } from "@/integrations/supabase/client";
import { getSupportedProviderIds } from "@/constants/providers";
import {
  getCategorySearchTerms,
  getCanonicalCategoriesForSlug,
  getNameFilterForSlug,
} from "@/constants/categories";
import type { ComparePanelConfig } from "@/lib/comparePanels";
import type { LiveTestRow } from "@/services/transformers/testDataTransformer";

export const COMPARE_SELECT =
  "id, test_name, provider_id, category, canonical_category, price, is_active, image_url, url, url_verified, biomarker_count, turnaround_days_text, turnaround_raw, sample_type, collection_method, collection_fee_type, collection_fee_amount, clinical_review_type, clinical_review_fee, lab_ukas_accredited, lab_cqc_regulated, lab_iso15189, created_at, updated_at";

/**
 * Panel comparisons read unified_provider_tests so provider collection fee
 * rules (and their notes) reach the comparison table.
 */
const PANEL_VIEW_SELECT =
  "id, test_name, provider_id, category:category_primary, price, image_url, url, url_verified, biomarker_count, turnaround_days_text, sample_type:sample_type_raw, collection_method, collection_fee_type, collection_fee_amount, collection_fee_note, clinical_review_type, clinical_review_fee, lab_ukas_accredited, lab_cqc_regulated, lab_iso15189, price_checked_at";

const DEFAULT_LIMIT = 600;

const escapeIlike = (s: string) => s.replace(/[%,()]/g, " ").trim();

/**
 * Query builder for test-related database queries
 */
export class TestQueryBuilder {
  /**
   * Build query for tests by category. Honours, in order:
   *   1. SLUG_TO_NAME_FILTER (sub-categories like menopause, female-fertility)
   *   2. SLUG_TO_CANONICAL_CATEGORIES (1:1 canonical_category match)
   *   3. ilike fallback across category / name / description
   */
  /** Panel matching: optional canonical narrowing + test-name fragments. */
  static buildPanelQuery(panel: ComparePanelConfig) {
    let query = supabase
      .from("unified_provider_tests")
      .select(PANEL_VIEW_SELECT)
      .gt("price", 0)
      .not("test_name", "ilike", "blood draw appointment")
      .order("price", { ascending: true })
      .limit(DEFAULT_LIMIT);

    if (panel.canonicals && panel.canonicals.length > 0) {
      query = query.in("category_primary", [...panel.canonicals]);
    }
    query = query.or(
      panel.includeNames
        .map((n) => `test_name.ilike.%${escapeIlike(n)}%`)
        .join(","),
    );
    for (const ex of panel.excludeNames ?? []) {
      query = query.not("test_name", "ilike", `%${escapeIlike(ex)}%`);
    }
    return query.returns<LiveTestRow[]>();
  }

  /**
   * Returns null when the category is not a plain slug (lower-case letters,
   * digits and single hyphens, at most 50 characters). The category comes
   * from the /compare URL, so nothing else may reach a filter string; callers
   * treat null as an unknown category with no results.
   */
  static buildCategoryQuery(category: string, providers: string[] = ["all"]) {
    if (category && !isSafeCategorySlug(category)) return null;
    let query = supabase
      .from("provider_tests")
      .select(COMPARE_SELECT)
      .eq("is_active", true)
      .order("price", { ascending: true })
      .limit(DEFAULT_LIMIT);

    if (category && category !== "all") {
      const nameFilter = getNameFilterForSlug(category);
      if (nameFilter) {
        if (nameFilter.canonicals && nameFilter.canonicals.length > 0) {
          query = query.in("canonical_category", nameFilter.canonicals);
        }
        const orConditions = nameFilter.includeNames
          .map((n) => `test_name.ilike.%${escapeIlike(n)}%`)
          .join(",");
        query = query.or(orConditions);
        if (nameFilter.excludeNames) {
          for (const ex of nameFilter.excludeNames) {
            query = query.not("test_name", "ilike", `%${escapeIlike(ex)}%`);
          }
        }
      } else {
        const canonicals = getCanonicalCategoriesForSlug(category);
        if (canonicals && canonicals.length > 0) {
          query = query.in("canonical_category", canonicals);
        } else {
          const categorySearchTerms = getCategorySearchTerms(category);
          const orConditions = [
            `category.ilike.%${category}%`,
            `canonical_category.ilike.%${category}%`,
            `test_name.ilike.%${category}%`,
            ...categorySearchTerms.map((term) => `test_name.ilike.%${term}%`),
            ...categorySearchTerms.map((term) => `description.ilike.%${term}%`),
          ].join(",");
          query = query.or(orConditions);
        }
      }
    }

    if (!providers.includes("all")) {
      query = query.in("provider_id", providers);
    } else {
      query = query.in("provider_id", getSupportedProviderIds());
    }

    return query;
  }

  /**
   * Build search query for tests. Scopes to the active category (if any)
   * and searches across name, description, category, canonical_category,
   * and biomarkers_list.
   */
  static buildSearchQuery(
    searchTerm: string,
    providers: string[] = ["all"],
    category?: string,
  ) {
    if (!searchTerm.trim()) {
      throw new Error("Search term cannot be empty");
    }

    const safeTerm = searchTerm.replace(/[(),]/g, " ").trim();

    let query = supabase
      .from("provider_tests")
      .select(COMPARE_SELECT)
      .eq("is_active", true)
      .or(
        [
          `test_name.ilike.%${safeTerm}%`,
          `description.ilike.%${safeTerm}%`,
          `category.ilike.%${safeTerm}%`,
          `canonical_category.ilike.%${safeTerm}%`,
        ].join(","),
      )
      .order("price", { ascending: true })
      .limit(DEFAULT_LIMIT);

    if (category && category !== "all") {
      const canonicals = getCanonicalCategoriesForSlug(category);
      if (canonicals && canonicals.length > 0) {
        query = query.in("canonical_category", canonicals);
      }
    }

    if (!providers.includes("all")) {
      query = query.in("provider_id", providers);
    } else {
      query = query.in("provider_id", getSupportedProviderIds());
    }

    return query;
  }

  /**
   * Build query for categories
   */
  static buildCategoriesQuery() {
    return supabase
      .from("provider_tests")
      .select("category, canonical_category")
      .eq("is_active", true)
      .in("provider_id", getSupportedProviderIds());
  }
}
