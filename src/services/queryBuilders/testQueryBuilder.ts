import { isSafeCategorySlug } from "@/lib/category-slug";
import { sanitiseSearchTerm } from "@/lib/search-term";
import { supabase } from "@/integrations/supabase/client";
import { getSupportedProviderIds } from "@/constants/providers";
import {
  categoryListingFilter,
  excludedNamePattern,
  getNameFilterForSlug,
} from "@/constants/categories";
import type { ComparePanelConfig } from "@/lib/comparePanels";
import type { LiveTestRow } from "@/services/transformers/testDataTransformer";

/** A row before its prices are merged from unified_provider_tests. */
export type UnpricedTestRow = Omit<LiveTestRow, "collection_routes">;

export const COMPARE_SELECT =
  "id, test_name, provider_id, category, canonical_category, price, is_active, is_addon, image_url, url, url_verified, biomarker_count, turnaround_days_text, turnaround_raw, sample_type, collection_method, clinical_review_type, clinical_review_fee, created_at, updated_at";

/** Panel comparisons read the listed tests. Callers add the prices (priceRows). */
const PANEL_VIEW_SELECT =
  "id, test_name, provider_id, category:category_primary, price, is_addon, image_url, url, url_verified, biomarker_count, turnaround_days_text, sample_type:sample_type_raw, collection_method, clinical_review_type, clinical_review_fee";

/** A panel is a handful of tests with one name. */
const PANEL_LIMIT = 600;

/**
 * Query builder for test-related database queries
 */
export class TestQueryBuilder {
  /**
   * Build query for tests by category. Honours, in order:
   *   1. SLUG_TO_NAME_FILTER (sub-categories like menopause, female-fertility)
   *   2. categoryListingFilter (the tests on that category's page)
   *   3. ilike fallback across category / name / description
   */
  /**
   * Panel matching: optional canonical narrowing + test-name fragments. Tests
   * on their own only, as on the home page's panels: Lola Health's £12 add-on
   * once stood for it in the thyroid comparison, first of all providers.
   */
  static buildPanelQuery(panel: ComparePanelConfig) {
    let query = supabase
      .from("unified_provider_tests")
      .select(PANEL_VIEW_SELECT)
      .eq("is_addon", false)
      .gt("price", 0)
      .not("test_name", "ilike", "blood draw appointment")
      .order("price", { ascending: true })
      .limit(PANEL_LIMIT);

    if (panel.canonicals && panel.canonicals.length > 0) {
      query = query.in("category_primary", [...panel.canonicals]);
    }
    query = query.or(
      panel.includeNames
        .map((n) => `test_name.ilike.%${sanitiseSearchTerm(n)}%`)
        .join(","),
    );
    for (const ex of panel.excludeNames ?? []) {
      query = query.not("test_name", "ilike", `%${sanitiseSearchTerm(ex)}%`);
    }
    return query.returns<UnpricedTestRow[]>();
  }

  /**
   * Returns null when the category is not a plain slug (lower-case letters,
   * digits and single hyphens, at most 50 characters). The category comes
   * from the /compare URL, so nothing else may reach a filter string; callers
   * treat null as an unknown category with no results. The caller reads it a
   * page at a time (allRows): a limit of 600 left out the 165 dearest of 765
   * tests until 31/12/2026.
   */
  static buildCategoryQuery(category: string, providers: string[] = ["all"]) {
    if (category && !isSafeCategorySlug(category)) return null;
    let query = supabase
      .from("provider_tests")
      .select(COMPARE_SELECT)
      .eq("is_active", true)
      .order("price", { ascending: true })
      .order("id", { ascending: true });

    if (category && category !== "all") {
      const nameFilter = getNameFilterForSlug(category);
      if (nameFilter) {
        if (nameFilter.canonicals && nameFilter.canonicals.length > 0) {
          query = query.in("canonical_category", nameFilter.canonicals);
        }
        const orConditions = nameFilter.includeNames
          .map((n) => `test_name.ilike.%${sanitiseSearchTerm(n)}%`)
          .join(",");
        query = query.or(orConditions);
        if (nameFilter.excludeNames) {
          for (const ex of nameFilter.excludeNames) {
            query = query.not("test_name", "imatch", excludedNamePattern(ex));
          }
        }
      } else {
        const listed = categoryListingFilter(category);
        if (listed) {
          query = query.or(listed);
        } else {
          const orConditions = [
            `category.ilike.%${category}%`,
            `canonical_category.ilike.%${category}%`,
            `test_name.ilike.%${category}%`,
            `description.ilike.%${category}%`,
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
   * and searches across name, description, category and canonical_category.
   * Returns null when nothing is left to search for once
   * the characters a filter cannot hold are out.
   */
  static buildSearchQuery(
    searchTerm: string,
    providers: string[] = ["all"],
    category?: string,
  ) {
    const safeTerm = sanitiseSearchTerm(searchTerm);
    if (!safeTerm) return null;
    return this.listedIn(providers, category).or(
      [
        `test_name.ilike.%${safeTerm}%`,
        `description.ilike.%${safeTerm}%`,
        `category.ilike.%${safeTerm}%`,
        `canonical_category.ilike.%${safeTerm}%`,
      ].join(","),
    );
  }

  /** These tests, within the same providers and category as a search. */
  static buildIdsQuery(
    ids: string[],
    providers: string[] = ["all"],
    category?: string,
  ) {
    return this.listedIn(providers, category).in("id", ids);
  }

  private static listedIn(providers: string[], category?: string) {
    let query = supabase
      .from("provider_tests")
      .select(COMPARE_SELECT)
      .eq("is_active", true)
      .order("price", { ascending: true })
      .order("id", { ascending: true });

    if (category && category !== "all") {
      const listed = categoryListingFilter(category);
      if (listed) query = query.or(listed);
    }
    return query.in(
      "provider_id",
      providers.includes("all") ? getSupportedProviderIds() : providers,
    );
  }
}
