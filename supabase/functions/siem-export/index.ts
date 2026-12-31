// SIEM export: sends new rows of four logs to an external security service's
// webhook (Datadog, Elastic, Splunk HEC, Panther and the like).
//
// Switched off: no cron job calls it, and it sends nothing until both
// SIEM_WEBHOOK_URL and SIEM_HMAC_SECRET are set. To switch it on, set the two
// secrets, then add a migration that schedules
//   select public.call_edge_with_service_role(
//     'https://clvuioagsgfadynuvodj.supabase.co/functions/v1/siem-export');
// every five minutes.
//
// - Called by a server holding the service role key, or by an admin with
//   two-step sign-in.
// - Every batch is signed with SIEM_HMAC_SECRET, so the receiver can check
//   where it came from.
// - What was sent last is kept in public.siem_export_cursor as a time and an
//   id. A batch counts as sent when the webhook accepted it. If the cursor
//   cannot be saved after that, the batch goes again: the receiver should
//   treat a row's id as unique.
// - It answers 502 when a source could not be sent, and says which. The
//   others are still sent.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { verifyAdminCaller } from "../_shared/admin-access.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import {
  authAdminProbe,
  isServiceRoleCaller,
} from "../_shared/service-role-auth.ts";

const BATCH_SIZE = 500;
/** At most this many rows of one source in a run: 5,000. */
const BATCHES_PER_RUN = 10;
const WEBHOOK_TIMEOUT_MS = 15_000;
/**
 * A row's time is when its transaction began, so a slow one can appear behind
 * rows already sent. Rows are left alone until they are this old.
 */
const SETTLE_MS = 60_000;
const START = "1970-01-01T00:00:00Z";
const NO_ID = "00000000-0000-0000-0000-000000000000";

/**
 * The columns that leave the platform, named one by one: a column added later
 * stays here until someone lists it. audit_logs.old_data and new_data hold
 * copies of people's records, and the address columns hold addresses, so none
 * of them is sent.
 */
const SOURCES = {
  audit_logs: {
    time: "created_at",
    columns:
      "id, user_id, action, table_name, record_id, created_at, reason_code, purpose, data_classification",
  },
  role_audit_log: {
    time: "created_at",
    columns: "id, actor_id, target_user_id, role, action, created_at",
  },
  edge_function_logs: {
    time: "created_at",
    columns:
      "id, function_name, status, http_status, duration_ms, error_message, triggered_by, created_at",
  },
  csp_reports: {
    time: "received_at",
    columns: "id, received_at, violated_directive, blocked_uri, document_uri",
  },
} as const;
type Source = keyof typeof SOURCES;

interface Destination {
  url: string;
  secret: string;
}

/** A reason in our own words, safe to answer with. */
class ExportError extends Error {}

async function sign(secret: string, body: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(body));
  return Array.from(new Uint8Array(mac), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

async function ship(
  to: Destination,
  source: Source,
  records: unknown[],
): Promise<void> {
  const body = JSON.stringify({
    source,
    exported_at: new Date().toISOString(),
    count: records.length,
    records,
  });
  let response: Response;
  try {
    response = await fetch(to.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-MHC-Source": source,
        "X-MHC-Signature": await sign(to.secret, body),
      },
      body,
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    });
  } catch {
    throw new ExportError("the webhook did not answer");
  }
  // Only the status is kept: the answer is another company's text.
  await response.body?.cancel();
  if (!response.ok)
    throw new ExportError(`the webhook answered HTTP ${response.status}`);
}

async function exportSource(
  db: SupabaseClient,
  to: Destination,
  source: Source,
): Promise<number> {
  const { time, columns } = SOURCES[source];
  const { data: cursor, error: cursorError } = await db
    .from("siem_export_cursor")
    .select("last_exported_at, last_exported_id")
    .eq("source", source)
    .maybeSingle();
  // Without the cursor everything would be sent again.
  if (cursorError || !cursor)
    throw new ExportError("its cursor could not be read");
  let at = (cursor["last_exported_at"] as string | null) ?? START;
  let id = (cursor["last_exported_id"] as string | null) ?? NO_ID;
  const settled = new Date(Date.now() - SETTLE_MS).toISOString();

  let sent = 0;
  for (let batch = 0; batch < BATCHES_PER_RUN; batch++) {
    // Rows can share a time (one statement writes many), so the position is
    // the time and the id together: by time alone the rest of a group that a
    // batch cut in two was never sent.
    const { data, error } = await db
      .from(source)
      .select(columns)
      .or(`${time}.gt."${at}",and(${time}.eq."${at}",id.gt.${id})`)
      .lt(time, settled)
      .order(time, { ascending: true })
      .order("id", { ascending: true })
      .limit(BATCH_SIZE);
    if (error) throw new ExportError("its rows could not be read");
    const rows = (data ?? []) as unknown as Array<Record<string, unknown>>;
    const last = rows.at(-1);
    if (last) {
      await ship(to, source, rows);
      at = String(last[time]);
      id = String(last["id"]);
      sent += rows.length;
    }
    const { error: saveError } = await db
      .from("siem_export_cursor")
      .update({
        ...(last ? { last_exported_at: at, last_exported_id: id } : {}),
        last_run_at: new Date().toISOString(),
        last_batch_size: rows.length,
        last_error: null,
      })
      .eq("source", source);
    if (saveError) throw new ExportError("its cursor could not be saved");
    if (rows.length < BATCH_SIZE) break;
  }
  return sent;
}

Deno.serve(
  withInvocationLog("siem-export", async (req) => {
    const url = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const authHeader = req.headers.get("Authorization") ?? "";
    const refusal = (await isServiceRoleCaller(
      authHeader,
      serviceKey,
      authAdminProbe(url),
    ))
      ? null
      : await verifyAdminCaller(authHeader);
    if (refusal)
      return Response.json(
        { error: refusal.error },
        { status: refusal.status },
      );

    const to: Destination = {
      url: Deno.env.get("SIEM_WEBHOOK_URL") ?? "",
      secret: Deno.env.get("SIEM_HMAC_SECRET") ?? "",
    };
    // Nothing leaves unsigned, or over an open connection.
    if (!to.url.startsWith("https://") || !to.secret)
      return Response.json(
        {
          error:
            "The security log export is switched off: SIEM_WEBHOOK_URL (https) and SIEM_HMAC_SECRET are not both set.",
        },
        { status: 503 },
      );

    const db = createClient(url, serviceKey, {
      auth: { persistSession: false },
    });
    const results: Array<{
      source: Source;
      exported?: number;
      error?: string;
    }> = [];
    for (const source of Object.keys(SOURCES) as Source[]) {
      try {
        results.push({ source, exported: await exportSource(db, to, source) });
      } catch (error) {
        const reason =
          error instanceof ExportError ? error.message : "it failed";
        results.push({ source, error: reason });
        // Best effort: the answer below carries the reason too.
        const { error: noteError } = await db
          .from("siem_export_cursor")
          .update({
            last_run_at: new Date().toISOString(),
            last_error: reason,
          })
          .eq("source", source);
        if (noteError)
          console.error(`siem-export: the ${source} error was not recorded`);
      }
    }
    const failed = results.filter((result) => result.error);
    return Response.json(
      {
        ok: failed.length === 0,
        ...(failed.length > 0
          ? {
              error: `Not exported: ${failed
                .map((result) => `${result.source} (${result.error})`)
                .join(", ")}.`,
            }
          : {}),
        results,
      },
      { status: failed.length === 0 ? 200 : 502 },
    );
  }),
);
