import { applyBlockReason, junkLabelSet } from "./biomarker-audit-rules";
import { summariseComparison } from "./biomarker-comparison";
import { readJunkScrapeLabels } from "./control-data.server";

export interface ApplyListResult {
  ok: boolean;
  message: string;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * Replaces one test's biomarker list with the list its provider publishes. The
 * browser names the sync run and the test: the lists are read here, from the
 * run, and every rule is checked again. The old list goes to
 * admin_activity_log, so a change can be put back.
 */
export async function applyProviderList(
  runId: string,
  testId: string,
  adminUserId: string,
): Promise<ApplyListResult> {
  const { supabaseAdmin: db } =
    await import("@/integrations/supabase/client.server");
  const [run, test, junkLabels] = await Promise.all([
    db
      .from("scrape_runs")
      .select("id, provider_id, finished_at, metadata")
      .eq("id", runId)
      .maybeSingle(),
    db
      .from("provider_tests")
      .select("id, provider_id, test_name, biomarkers_list, updated_at")
      .eq("id", testId)
      .eq("is_active", true)
      .maybeSingle(),
    readJunkScrapeLabels(),
  ]);
  if (run.error || test.error)
    return { ok: false, message: "The check could not be read. Try again." };
  if (!test.data)
    return { ok: false, message: "This test is no longer listed." };

  const metadata = isObject(run.data?.metadata) ? run.data.metadata : {};
  const difference = run.data
    ? summariseComparison(
        [run.data.provider_id],
        [
          {
            id: run.data.id,
            provider_id: run.data.provider_id,
            finished_at: run.data.finished_at,
            biomarker_check: metadata["biomarker_check"],
            review_items: metadata["review_items"],
          },
        ],
      ).differences.find((item) => item.testId === testId)
    : undefined;
  if (!run.data || !difference)
    return {
      ok: false,
      message: "That sync run holds no difference for this test.",
    };

  const current = Array.isArray(test.data.biomarkers_list)
    ? test.data.biomarkers_list.filter(
        (name): name is string => typeof name === "string",
      )
    : [];
  const blocked = applyBlockReason({
    difference,
    checkedAt: run.data.finished_at,
    currentList: current,
    junkLabels: junkLabelSet(junkLabels),
    now: Date.now(),
  });
  if (blocked) return { ok: false, message: blocked };

  const next = difference.provider ?? [];
  const { data: updated, error } = await db
    .from("provider_tests")
    .update({
      biomarkers_list: next,
      biomarker_count: next.length,
      biomarkers_not_stated: false,
    })
    .eq("id", testId)
    .eq("is_active", true)
    // Nothing is written if the row changed after it was read above.
    .eq("updated_at", test.data.updated_at)
    .select("id");
  const ok = !error && (updated ?? []).length === 1;
  const message = ok
    ? `${test.data.test_name} now lists ${next.length} ${next.length === 1 ? "biomarker" : "biomarkers"}. Public pages follow within a few minutes.`
    : error
      ? "The database refused the change. Nothing was written."
      : "The test changed while you were looking at it. Nothing was written.";

  // The audit row is best effort: a failed log write never hides the result.
  const { error: logError } = await db.from("admin_activity_log").insert([
    {
      admin_user_id: adminUserId,
      action: "biomarker_list_applied",
      resource_type: "provider_tests",
      resource_id: testId,
      resource_name: test.data.test_name,
      old_value: { biomarkers_list: current },
      new_value: { biomarkers_list: next, scrape_run_id: runId },
      success: ok,
      error_message: ok ? null : message,
    },
  ]);
  if (logError) console.error("biomarker apply: audit log write failed");
  return { ok, message };
}
