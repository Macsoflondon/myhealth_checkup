// record-purge: works the My Health Record deletion queue (migration A6).
//
// When a user deletes a report, deletes their whole record or withdraws
// storage consent, private.record_purge_queue gets one row per uploaded file.
// Files in Storage can only be removed through the Storage API, so this
// function, run hourly by pg_cron through call_edge_with_service_role,
// claims due rows with record_purge_due(), removes each file and then calls
// record_purge_complete(), which deletes the report's database rows.
// A failed removal is recorded on the queue row and retried on the next run, and
// the run answers 500: these are files a user asked us to delete, so a run that
// left some behind must show as failed.
// The daily retention job removes the profile once every file row is done.
//
// Security: verify_jwt is off for this function; the caller must present the
// service role key, compared in constant time. Only the test-results bucket
// can be purged, whatever the queue row says.
import { createClient } from "npm:@supabase/supabase-js@2";
import { constantTimeEqual } from "../_shared/mhc-auth.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";

const ALLOWED_BUCKETS = new Set(["test-results"]);
// One claim per run: a row whose removal fails is retried next hour rather
// than reclaimed within the same run.
const BATCH = 200;

type Due = { queue_id: number; storage_bucket: string; storage_path: string };

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(
  withInvocationLog("record-purge", async (req) => {
    if (req.method !== "POST")
      return json(405, { error: "method_not_allowed" });

    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const presented = (req.headers.get("authorization") ?? "").replace(
      /^Bearer\s+/i,
      "",
    );
    if (!serviceKey || !constantTimeEqual(presented, serviceKey)) {
      return json(401, { error: "unauthorised" });
    }

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey, {
      auth: { persistSession: false },
    });

    let removed = 0;
    let failed = 0;
    const { data, error } = await supabase.rpc("record_purge_due", {
      p_limit: BATCH,
    });
    if (error) {
      console.error("record_purge_due failed", error.message);
      return json(500, {
        error: "The list of files due for deletion could not be read.",
        removed,
        failed,
      });
    }
    const due = (data ?? []) as Due[];

    for (const row of due) {
      let problem: string | null = null;
      if (!ALLOWED_BUCKETS.has(row.storage_bucket)) {
        problem = `bucket not allowed: ${row.storage_bucket}`;
      } else {
        // remove() succeeds when the object is already gone, so a retry after
        // a partial run still completes the row.
        const { error: removeError } = await supabase.storage
          .from(row.storage_bucket)
          .remove([row.storage_path]);
        if (removeError) problem = removeError.message;
      }

      const { error: completeError } = await supabase.rpc(
        "record_purge_complete",
        { p_queue_id: row.queue_id, p_error: problem },
      );
      if (completeError) {
        console.error("record_purge_complete failed", completeError.message);
        failed++;
      } else if (problem) {
        console.error("file removal failed", row.queue_id, problem);
        failed++;
      } else {
        removed++;
      }
    }

    if (failed > 0)
      return json(500, {
        error: `${failed} of ${due.length} files due for deletion could not be deleted. They are tried again every hour.`,
        removed,
        failed,
      });
    return json(200, { removed, failed });
  }),
);
