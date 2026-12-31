import { toPromotionResult, type PromotionRunResult } from "./promotion-result";

/**
 * Runs promote-provider-tests with the service role and records the run in
 * admin_activity_log. The caller has already been checked for the admin role
 * and a two-step sign-in; the browser cannot call the job itself.
 */
export async function runPromotionJob(
  adminUserId: string,
): Promise<PromotionRunResult> {
  const { supabaseAdmin } =
    await import("@/integrations/supabase/client.server");
  const url = process.env["SUPABASE_URL"];
  const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !serviceKey)
    return {
      ...toPromotionResult(null, null),
      message: "Promotion is not configured on the server.",
    };

  let result: PromotionRunResult;
  try {
    const response = await fetch(`${url}/functions/v1/promote-provider-tests`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${serviceKey}`,
      },
      body: "{}",
      signal: AbortSignal.timeout(120_000),
    });
    const body: unknown = await response.json().catch(() => null);
    result = toPromotionResult(response.status, body);
  } catch (error) {
    result = toPromotionResult(null, null);
    // Given up after two minutes: the job itself may be at work still.
    if ((error as { name?: unknown } | null)?.name === "TimeoutError")
      result.message =
        "No answer came within two minutes. The job may still be running: its result appears in the list below.";
  }

  // The audit row is best effort: a failed log write never hides the result.
  try {
    await supabaseAdmin.from("admin_activity_log").insert([
      {
        admin_user_id: adminUserId,
        action: "promotion_run",
        resource_type: "edge_function",
        resource_name: "promote-provider-tests",
        new_value: {
          status: result.status,
          processed: result.processed,
          master_created: result.masterCreated,
          mappings_upserted: result.mappingsUpserted,
          skipped: result.skipped,
          errors: result.errorCount,
        },
        success: result.ok,
        error_message: result.ok ? null : result.message,
      },
    ]);
  } catch {
    console.error("promotion run: audit log write failed");
  }
  return result;
}
