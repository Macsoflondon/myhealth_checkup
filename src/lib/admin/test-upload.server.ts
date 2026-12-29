import { readPaged } from "./control-data.server";
import {
  BUNDLED_TESTS,
  planTestUpload,
  type UploadCatalogueRow,
  type UploadPlanRow,
} from "./test-upload-plan";

export interface AddedTest {
  id: string;
  name: string;
  ok: boolean;
  message: string;
}

async function adminDb() {
  const { supabaseAdmin } =
    await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

const PROVIDERS = [...new Set(BUNDLED_TESTS.map((test) => test.providerId))];
const UNIQUE_VIOLATION = "23505";

/** Compares the built-in list with today's catalogue. Reads only. */
export async function readTestUploadPlan(): Promise<UploadPlanRow[]> {
  const db = await adminDb();
  const [catalogue, exclusions, changes] = await Promise.all([
    readPaged((from, to) =>
      db
        .from("provider_tests")
        .select("id, provider_id, test_name, url, price, is_active")
        .in("provider_id", PROVIDERS)
        .order("id")
        .range(from, to),
    ),
    db
      .from("provider_test_exclusions")
      .select("provider_id, product_path, reason")
      .in("provider_id", PROVIDERS),
    db
      .from("product_change_log")
      .select("provider_test_id")
      .in("provider_id", PROVIDERS)
      .eq("change_type", "delisted_manual")
      .limit(1000),
  ]);
  // A test must never look new because a check could not be read.
  if (exclusions.error || changes.error || catalogue.capped)
    throw new Error("The catalogue could not be checked");
  return planTestUpload({
    tests: BUNDLED_TESTS,
    catalogue: catalogue.rows as unknown as UploadCatalogueRow[],
    exclusions: exclusions.data ?? [],
    retiredByHand: new Set(
      (changes.data ?? []).map((change) => String(change.provider_test_id)),
    ),
  });
}

/**
 * Adds the ticked tests. The browser sends ids only: the list is compared
 * with the catalogue again here, so a test listed since the page opened is
 * skipped. Existing rows are never touched.
 */
export async function addBundledTestsToCatalogue(
  ids: readonly string[],
  adminUserId: string,
): Promise<AddedTest[]> {
  const db = await adminDb();
  const ticked = new Set(ids);
  const plan = (await readTestUploadPlan()).filter((test) =>
    ticked.has(test.id),
  );
  const results: AddedTest[] = [];
  for (const test of plan) {
    const outcome = (ok: boolean, message: string) =>
      results.push({ id: test.id, name: test.name, ok, message });
    if (test.state !== "new") {
      outcome(false, test.reason);
      continue;
    }
    const { data, error } = await db
      .from("provider_tests")
      .insert({
        provider_id: test.providerId,
        test_name: test.name,
        price: test.price,
        url: test.url,
        category: test.category,
        is_active: true,
        // The columns default to "yes". The list does not say, so neither do we.
        home_kit_available: null,
        gp_review_included: null,
      })
      .select("id")
      .maybeSingle();
    if (error?.code === UNIQUE_VIOLATION)
      outcome(false, "The catalogue already has a test with this name.");
    else if (error) outcome(false, "The database refused it.");
    // The exclusion trigger drops the insert without an error.
    else if (!data) outcome(false, "This product is kept off the site.");
    else outcome(true, "Added.");
  }

  // The audit row is best effort: a failed log write never hides the result.
  const added = results.filter((result) => result.ok);
  const { error: logError } = await db.from("admin_activity_log").insert([
    {
      admin_user_id: adminUserId,
      action: "test_upload",
      resource_type: "provider_tests",
      resource_name: "Built-in test list",
      new_value: {
        added: added.map((result) => result.name),
        not_added: results
          .filter((result) => !result.ok)
          .map(({ name, message }) => ({ name, reason: message })),
      },
      success: added.length === results.length,
    },
  ]);
  if (logError) console.error("test upload: audit log write failed");
  return results;
}
