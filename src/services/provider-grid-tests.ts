import { supabase } from "@/integrations/supabase/client";

/**
 * The columns of provider_tests a test card shows (ProviderTestCardData), by
 * name. A visitor may not read every column of that table, so a request for
 * all of them is refused (public-score-columns.test.ts).
 */
export const PROVIDER_CARD_COLUMNS =
  "id, provider_id, test_name, image_url, price, category, sample_type, collection_method, measurement_type, who_should_test, home_kit_available, clinic_visit_available, url, url_verified, biomarker_count, biomarkers_list, description, what_is_tested, preparation_notes, test_limitations, turnaround_days_text, popularity_rank, is_popular, is_addon, purchase_notes";

export async function getProviderGridTests(dbId: string, limit: number) {
  const { data, error } = await supabase
    .from("provider_tests")
    .select(PROVIDER_CARD_COLUMNS)
    .eq("provider_id", dbId)
    .eq("is_active", true)
    .not("price", "is", null)
    .order("is_addon", { ascending: true, nullsFirst: true })
    .order("is_popular", { ascending: false, nullsFirst: false })
    .order("popularity_rank", { ascending: true, nullsFirst: false })
    .limit(limit);
  if (error) throw error;
  return data ?? [];
}
