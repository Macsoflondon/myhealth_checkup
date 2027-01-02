import { turnaroundSortDays } from "@/lib/resolve-test-fields";
import { useQuery } from "@tanstack/react-query";
import { priceHeadline } from "@/lib/collection-routes";
import { priceRows } from "@/lib/viewPricing";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { allRows } from "../../../supabase/functions/_shared/all-rows";
import { CategoryTestItem } from "@/components/category/CategoryPageLayout";
import { categoryMenuIconFor } from "@/components/header/menuIcons";

const PROVIDER_NAMES: Record<string, string> = {
  medichecks: "Medichecks",
  "goodbody-clinic": "Goodbody Clinic",
  "lola-health": "Lola Health",
  randox: "Randox Health",
  "london-medical-laboratory": "London Medical Laboratory",
  "london-health-company": "London Health Company",
  clinilabs: "Clinilabs",
  "sports-blood-tests": "EDGE",
  "medical-diagnosis": "Medical Diagnosis",
};

const ALL_TESTS_COLUMNS =
  "id,provider_id,test_name,description,price,url,image_url,biomarker_count,biomarkers_list,turnaround_days_text,is_popular,popularity_rank,sample_type,category,source_section_label,canonical_category,is_addon,in_stock";

type AllTestsRow = Pick<
  Database["public"]["Tables"]["provider_tests"]["Row"],
  | "id"
  | "provider_id"
  | "test_name"
  | "description"
  | "price"
  | "url"
  | "image_url"
  | "biomarker_count"
  | "biomarkers_list"
  | "turnaround_days_text"
  | "is_popular"
  | "category"
  | "canonical_category"
  | "is_addon"
  | "in_stock"
>;

export function useAllTests() {
  return useQuery({
    queryKey: ["all-tests-db"],
    queryFn: async (): Promise<CategoryTestItem[]> => {
      const data = await allRows<AllTestsRow>((from, to) =>
        supabase
          .from("provider_tests")
          .select(ALL_TESTS_COLUMNS)
          .eq("is_active", true)
          .not("url", "is", null)
          .not("canonical_category", "is", null)
          .order("is_popular", { ascending: false })
          .order("popularity_rank", { ascending: true, nullsFirst: false })
          .order("price", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to),
      );

      return (await priceRows(data)).map((row): CategoryTestItem => {
        const providerName = PROVIDER_NAMES[row.provider_id] || row.provider_id;
        const headline = priceHeadline(row);
        const biomarkers = Array.isArray(row.biomarkers_list)
          ? (row.biomarkers_list as unknown[]).map(String).slice(0, 6)
          : [];
        const turnaroundDays = turnaroundSortDays(row.turnaround_days_text);
        const badgeColor = categoryMenuIconFor(row.canonical_category).color;

        return {
          id: row.id,
          providerId: row.provider_id,
          popular: !!row.is_popular,
          badgeColor,
          provider: providerName,
          testPrice: row.price,
          routes: row.collection_routes,
          priceNum: headline.amount,
          price: `${headline.text} (${headline.shortLabel})`,
          turnaround: row.turnaround_days_text || null,
          turnaroundDays,
          biomarkerCount: row.biomarker_count || null,
          countLabel: row.count_label,
          title: row.test_name,
          desc: row.description || null,
          biomarkers,
          category: row.category || row.canonical_category,
          isAddon: !!row.is_addon,
          inStock: row.in_stock,
          url: row.url || undefined,
          imageUrl: row.image_url || undefined,
        };
      });
    },
    staleTime: 5 * 60 * 1000,
  });
}
