import { applyBlockReason, junkLabelSet } from "./biomarker-audit-rules";
import { summariseComparison } from "./biomarker-comparison";
import { readJunkScrapeLabels } from "./control-data.server";

export interface ApplyListResult {
  ok: boolean;
  message: string;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** Why admin_apply_biomarker_list() wrote nothing. */
const REFUSALS: Record<string, string> = {
  not_listed: "This test is no longer listed.",
  changed:
    "The test changed while you were looking at it. Nothing was written.",
  no_list: "That sync run holds no list for this test. Nothing was written.",
};

/** The admin's own connection, so the database sees who asks. */
export interface AdminRpc {
  rpc: (
    name: "admin_apply_biomarker_list",
    args: { p_run_id: string; p_test_id: string; p_updated_at: string },
  ) => PromiseLike<{ data: unknown; error: { code?: string } | null }>;
}

/**
 * Replaces one test's biomarker list with the list its provider publishes. The
 * browser names the sync run and the test: the lists are read here, from the
 * run, and every rule is checked again. The database keeps the old list in
 * admin_activity_log in the same step, so a change can be put back.
 */
export async function applyProviderList(
  runId: string,
  testId: string,
  admin: AdminRpc,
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

  // The change and its log row are one database step, made with the admin's own
  // sign-in: the old list is kept, or nothing is changed.
  const { data: answer, error } = await admin.rpc(
    "admin_apply_biomarker_list",
    {
      p_run_id: runId,
      p_test_id: testId,
      // Nothing is written if the row changed after it was read above.
      p_updated_at: test.data.updated_at,
    },
  );
  if (error) {
    console.error("biomarker apply:", error.code);
    return {
      ok: false,
      message: "The database refused the change. Nothing was written.",
    };
  }
  const applied = isObject(answer) ? answer : {};
  if (applied["ok"] !== true)
    return {
      ok: false,
      message:
        REFUSALS[String(applied["reason"])] ??
        "The database gave no answer. Check the test before you try again.",
    };
  const count = Number(applied["biomarkers"]);
  return {
    ok: true,
    message: `${test.data.test_name} now lists ${count} ${count === 1 ? "biomarker" : "biomarkers"}. Public pages follow within a few minutes.`,
  };
}
