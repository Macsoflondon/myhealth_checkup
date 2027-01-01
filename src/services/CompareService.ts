import { supabase } from "@/integrations/supabase/client";
import type { CompareTestData } from "@/types";
import { baseTestId } from "@/lib/collectionVariants";
import { isUuid } from "@/lib/is-uuid";
import { priceHeadline, wholePrice } from "@/lib/collection-routes";
import { searchFilters } from "@/lib/search-term";
import { priceRows } from "@/lib/viewPricing";
import { allRows } from "../../supabase/functions/_shared/all-rows";
import { withTestsNamingBiomarker } from "./tests-naming-biomarker";
import { soldOutTestIdSet } from "./sold-out-tests";
import { TestDataTransformer } from "./transformers/testDataTransformer";

import {
  TestQueryBuilder,
  type UnpricedTestRow,
} from "./queryBuilders/testQueryBuilder";
import { getComparePanel } from "@/lib/comparePanels";
import { providers as coreProviders } from "@/constants/providers";

/** unified_provider_tests columns read for URL-resolved comparisons. */
interface UnifiedCompareRow {
  id: string | null;
  test_name: string | null;
  provider_id: string | null;
  category_primary: string | null;
  price: number | null;
  description: string | null;
  url: string | null;
  url_verified: boolean | null;
  image_url: string | null;
  biomarker_count: number | null;
  biomarkers_list: unknown;
  turnaround_days_text: string | null;
  sample_type: string | null;
  collection_method: string | null;
  is_addon: boolean | null;
  clinical_review_type: string | null;
  clinical_review_fee: number | null;
}

// Re-export for backwards compatibility
export type { CompareTestData };

export class CompareService {
  // ============================================================================
  // Core Query Methods
  // ============================================================================

  // A failed read throws, so React Query tries again and the page can say so.
  // It once answered an empty list, and visitors read "0 tests in this
  // category" during an outage.
  static async getTestsByCategory(
    category: string,
    providers: string[] = ["all"],
  ): Promise<CompareTestData[]> {
    // provider_tests is kept current by the six-hourly mhc-* price sync, so
    // comparisons always read it rather than scraping on page load.
    const build = () =>
      TestQueryBuilder.buildCategoryQuery(category, providers);
    const first = build();
    if (!first) return [];
    const rows = await allRows<UnpricedTestRow>((from, to) =>
      (from === 0 ? first : build()!).range(from, to),
    );

    return TestDataTransformer.transformMultiple(await priceRows(rows)).map(
      (test) => ({
        ...test,
        dataSource: "database" as const,
        lastUpdated: new Date().toISOString(),
      }),
    );
  }

  /**
   * Resolve a shareable list of test ids (from the URL) back into comparison rows.
   * Results are returned in the order the ids were requested; unknown ids are dropped.
   */
  static async getTestsByIds(ids: string[]): Promise<CompareTestData[]> {
    // The ids come from an address. The database refuses the whole read when
    // one of them is not a UUID, so such an id counts as one we do not list.
    const unique = Array.from(new Set(ids.map(baseTestId))).filter(isUuid);
    if (unique.length === 0) return [];

    const { data, error } = await supabase
      .from("unified_provider_tests")
      .select(
        "id, test_name, provider_id, category_primary, price, description, url, url_verified, image_url, biomarker_count, biomarkers_list, turnaround_days_text, sample_type, collection_method, is_addon, clinical_review_type, clinical_review_fee",
      )
      .in("id", unique)
      .returns<UnifiedCompareRow[]>();

    if (error) throw error;

    const rows: UnpricedTestRow[] = (data ?? [])
      .filter((row) => Boolean(row.id) && Boolean(row.test_name))
      .map((row) => ({
        id: row.id as string,
        test_name: row.test_name as string,
        provider_id: row.provider_id ?? "",
        category: row.category_primary ?? null,
        price: row.price ?? null,
        description: row.description ?? null,
        is_active: true,
        url: row.url ?? null,
        url_verified: row.url_verified ?? null,
        image_url: row.image_url ?? null,
        biomarker_count: row.biomarker_count ?? null,
        biomarkers_list: row.biomarkers_list ?? null,
        turnaround_days_text: row.turnaround_days_text ?? null,
        sample_type: row.sample_type ?? null,
        collection_method: row.collection_method ?? null,
        is_addon: row.is_addon ?? null,
        clinical_review_type: row.clinical_review_type ?? null,
        clinical_review_fee: row.clinical_review_fee ?? null,
      }));

    return this.orderByIds(
      TestDataTransformer.transformMultiple(await priceRows(rows)),
      unique,
    );
  }

  private static orderByIds(
    tests: CompareTestData[],
    ids: string[],
  ): CompareTestData[] {
    const byId = new Map(tests.map((t) => [t.id, t]));
    return ids
      .map((id) => byId.get(id))
      .filter((t): t is CompareTestData => Boolean(t));
  }

  /**
   * Resolve every equivalent test for a live-comparison panel (see
   * COMPARE_PANELS), keeping the cheapest listing per provider. Used by the
   * "Compare all providers" CTA — no new data, just a narrowed view of the
   * existing catalogue.
   */
  static async getPanelTests(panelSlug: string): Promise<CompareTestData[]> {
    const panel = getComparePanel(panelSlug.trim());
    if (!panel) return [];

    const { data, error } = await TestQueryBuilder.buildPanelQuery(panel);
    if (error) throw error;
    const [tests, soldOut] = await Promise.all([
      priceRows(data ?? []).then((rows) =>
        TestDataTransformer.transformMultiple(rows),
      ),
      soldOutTestIdSet(),
    ]);
    const cheapestByProvider = new Map<string, CompareTestData>();

    // A price that covers taking the sample first, so tests compare like for
    // like. A test on sale beats a sold-out one whatever their prices: a
    // sold-out test stands for its provider only when it has no other.
    const totalOf = (t: CompareTestData) =>
      wholePrice(t) ?? priceHeadline(t).amount ?? Infinity;
    const better = (a: CompareTestData, b: CompareTestData) =>
      Number(soldOut.has(a.id)) - Number(soldOut.has(b.id)) ||
      totalOf(a) - totalOf(b);
    for (const test of tests) {
      if (!test.price || test.price <= 0) continue;
      const key = test.provider || test.id;
      const current = cheapestByProvider.get(key);
      if (!current || better(test, current) < 0)
        cheapestByProvider.set(key, test);
    }

    const listed = Array.from(cheapestByProvider.values()).sort(better);

    // Show every provider we cover: those without an equivalent listing get
    // an explicit "not listed" column rather than being silently hidden. A
    // limit of eight hid the ninth, EDGE, until 01/01/2027.
    const covered = new Set(listed.map((t) => t.provider.toLowerCase()));
    const unlisted: CompareTestData[] = coreProviders
      .filter((p) => !covered.has(p.name.toLowerCase()))
      .map((p) => ({
        id: `unlisted-${p.id}`,
        name: "Not listed by this provider",
        provider: p.name,
        providerLogo: p.logo,
        price: 0,
        collection_routes: null,
        category: panel.label,
        description: "",
        available: false,
        features: { turnaround: "", collection: "" },
      }));

    return [...listed, ...unlisted];
  }

  static async searchTests(
    searchTerm: string,
    providers: string[] = ["all"],
    category?: string,
  ): Promise<CompareTestData[]> {
    if (searchFilters(searchTerm).length === 0) return [];
    // The words in a test's own text: where a word starts, and inside words
    // only when that finds nothing.
    const byText = async (): Promise<UnpricedTestRow[]> => {
      for (const filter of searchFilters(searchTerm)) {
        const rows = await allRows<UnpricedTestRow>((from, to) =>
          TestQueryBuilder.buildSearchQuery(filter, providers, category).range(
            from,
            to,
          ),
        );
        if (rows.length > 0) return rows;
      }
      return [];
    };
    // With the tests that measure a biomarker of that name.
    const rows = await withTestsNamingBiomarker(searchTerm, byText(), (ids) =>
      TestQueryBuilder.buildIdsQuery(ids, providers, category),
    );
    return TestDataTransformer.transformMultiple(await priceRows(rows));
  }
}
