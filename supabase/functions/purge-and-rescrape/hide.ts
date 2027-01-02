import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

interface HiddenTest {
  id: string;
  test_name: string | null;
  price: number | null;
  url: string | null;
}

/**
 * Switches off every listed test of a provider and records each one as
 * "delisted_auto". The live syncs bring a test back only when its newest
 * change log entry says a job hid it: without the entry the test counts as
 * hidden by a person and stays off for good. When the entries cannot be
 * written the tests are switched on again and the run fails.
 */
export async function hideListedTests(
  db: SupabaseClient,
  providerId: string,
): Promise<number> {
  const { data, error } = await db
    .from("provider_tests")
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq("provider_id", providerId)
    .eq("is_active", true)
    .select("id, test_name, price, url");
  if (error) throw error;
  const hidden = (data ?? []) as HiddenTest[];
  if (hidden.length === 0) return 0;

  const { error: logError } = await db.from("product_change_log").insert(
    hidden.map((test) => ({
      provider_test_id: test.id,
      provider_id: providerId,
      change_type: "delisted_auto",
      old_value: {
        is_active: true,
        test_name: test.test_name,
        price: test.price,
        url: test.url,
      },
      new_value: {
        is_active: false,
        reason: "switched off by a full re-read of the provider",
      },
      changed_by: "purge-and-rescrape",
    })),
  );
  if (logError) {
    const { error: undoError } = await db
      .from("provider_tests")
      .update({ is_active: true })
      .eq("provider_id", providerId)
      .in(
        "id",
        hidden.map((test) => test.id),
      );
    if (undoError)
      console.error(
        `[purge-and-rescrape] ${hidden.length} ${providerId} tests are off with no change log row: ${undoError.message}`,
      );
    throw logError;
  }
  return hidden.length;
}
