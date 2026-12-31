// The change log row of work an admin starts by hand, written by the function
// that does the work, in the same request. The page that asked cannot skip it,
// forge it or lose it when its tab closes.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.51.0";
import { ADMIN_RUNS, type AdminRun, runFailure } from "./admin-runs.ts";

const WRITE_TIMEOUT_MS = 5_000;

async function writeRun(
  run: AdminRun,
  adminId: string,
  failure: string | null,
): Promise<void> {
  try {
    const db = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { type, about } = ADMIN_RUNS[run];
    const { error } = await db
      .from("admin_activity_log")
      .insert({
        admin_user_id: adminId,
        action: run,
        resource_type: type,
        resource_name: about,
        success: failure === null,
        error_message: failure,
      })
      .abortSignal(AbortSignal.timeout(WRITE_TIMEOUT_MS));
    if (error) console.error(`${run}: the change log was not written`);
  } catch {
    console.error(`${run}: the change log was not written`);
  }
}

/**
 * Runs the work and records who asked and how it ended. `adminId` is an admin
 * the function has already checked, or null for a scheduled or server call,
 * which leaves no row. A row that cannot be written stops nothing.
 */
export async function recordedRun(
  run: AdminRun,
  adminId: string | null,
  work: () => Promise<Response>,
): Promise<Response> {
  if (adminId === null) return await work();
  let response: Response;
  try {
    response = await work();
  } catch (error) {
    await writeRun(run, adminId, "It stopped with a fault of ours.");
    throw error;
  }
  const body: unknown = await response
    .clone()
    .json()
    .catch(() => null);
  await writeRun(run, adminId, runFailure(run, response.ok, body));
  return response;
}
