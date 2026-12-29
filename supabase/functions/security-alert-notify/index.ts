// Sends operational alerts to the enabled recipients in
// security_alert_recipients whose alert_types include the alert's type:
// cron_failure, rls_failure, backup_restore_failure, system_down,
// system_recovered and soc_incident_opened (rules in ./alerts.ts). A
// test_alert goes only to the one enabled recipient named by recipient_id.
//
// Every attempt leaves one row in public.alert_deliveries with its real
// outcome. Until 29/12/2026 an alert with no recipient answered 200 and was
// logged as a success, so a high-severity incident on 23/12/2026 reached no
// one and nothing showed it. Now it answers 424 and is recorded as a failure.
//
// Auth: service role bearer only (verify_jwt = false, checked in ./auth.ts:
// this function's own key, or another key the Auth admin API accepts). Called
// by Postgres (system_health_check, private.alert_failed_cron_runs), by
// soc-cluster and security-scan-snapshot, by the backup-restore script and by
// the site's admin server function for test alerts. Never by a browser.

import {
  createClient,
  type SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import { authAdminProbe, isServiceRoleCaller } from "./auth.ts";
import {
  type AlertPayload,
  payloadProblem,
  type RecipientRow,
  recipientsFor,
  renderHtml,
  TEST_ALERT_TYPE,
} from "./alerts.ts";
import { RESEND_TEST_SENDER, sendAlertEmail } from "./send.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

// Resend only sends from verified domains. Until myhealthcheckup.co.uk is
// verified there, send.ts falls back to Resend's own test sender.
const DEFAULT_FROM_ADDRESS = "support@myhealthcheckup.co.uk";

interface DeliveryRow {
  alert_type: string;
  subject: string;
  outcome: "sent" | "no_recipient" | "refused" | "failed";
  recipients: number;
  sender: string | null;
  provider_status: number | null;
  error: string | null;
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

/** Best effort: a failed write is logged and never changes the answer. */
async function recordDelivery(
  supa: SupabaseClient,
  row: DeliveryRow,
): Promise<void> {
  const { error } = await supa.from("alert_deliveries").insert({
    ...row,
    subject: row.subject.slice(0, 300),
    error: row.error?.slice(0, 500) ?? null,
  });
  if (error) console.error("alert delivery could not be recorded", error.code);
}

Deno.serve(
  withInvocationLog("security-alert-notify", async (req) => {
    if (req.method === "OPTIONS")
      return new Response("ok", { headers: corsHeaders });

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // Internal callers only. Without this, anyone could email the recipients
    // text of their own choosing.
    if (
      !(await isServiceRoleCaller(
        req.headers.get("Authorization") ?? "",
        serviceKey,
        authAdminProbe(supabaseUrl),
      ))
    )
      return json({ error: "Unauthorized" }, 401);

    let payload: AlertPayload;
    try {
      payload = (await req.json()) as AlertPayload;
    } catch {
      return json({ error: "The body is not JSON" }, 400);
    }
    const problem = payloadProblem(payload);
    if (problem) return json({ error: problem }, 400);

    // Dry run: render only. No database read, no email.
    if (payload.dry_run)
      return json({
        dry_run: true,
        to: ["dry-run@example.test"],
        subject: payload.subject,
        html: renderHtml(payload),
      });

    const supa = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false },
    });
    // A test alert reads the one chosen recipient; every other alert reads
    // the enabled recipients routed to its type.
    const lookup = supa
      .from("security_alert_recipients")
      .select("id, email, enabled, alert_types")
      .eq("enabled", true);
    const { data: recipients, error: lookupError } =
      payload.alert_type === TEST_ALERT_TYPE
        ? await lookup.eq("id", payload.recipient_id ?? "")
        : await lookup.contains("alert_types", [payload.alert_type]);

    const attempt = {
      alert_type: payload.alert_type,
      subject: payload.subject,
      recipients: 0,
      sender: null,
      provider_status: null,
    };
    if (lookupError) {
      console.error("recipient lookup failed", lookupError.code);
      await recordDelivery(supa, {
        ...attempt,
        outcome: "failed",
        error: "The list of recipients could not be read.",
      });
      return json({ error: "The list of recipients could not be read." }, 500);
    }

    const to = recipientsFor(payload, (recipients ?? []) as RecipientRow[]);
    if (to.length === 0) {
      console.error("no recipient for", payload.alert_type);
      const error = `No one is set to receive ${payload.alert_type} alerts.`;
      await recordDelivery(supa, {
        ...attempt,
        outcome: "no_recipient",
        error,
      });
      return json({ sent: 0, reason: "no_recipient", error }, 424);
    }

    const apiKey = Deno.env.get("RESEND_API_KEY");
    if (!apiKey) {
      const error = "RESEND_API_KEY is not set, so no alert can be emailed.";
      await recordDelivery(supa, { ...attempt, outcome: "failed", error });
      return json({ sent: 0, reason: "failed", error }, 500);
    }

    const result = await sendAlertEmail(
      { to, subject: payload.subject, html: renderHtml(payload) },
      {
        apiKey,
        from: Deno.env.get("ALERT_FROM_ADDRESS") ?? DEFAULT_FROM_ADDRESS,
      },
    );
    await recordDelivery(supa, {
      ...attempt,
      outcome: result.outcome,
      recipients: result.accepted,
      sender: result.sender,
      provider_status: result.status,
      error: result.error,
    });
    if (result.error) console.error("alert email:", result.error);
    if (result.outcome !== "sent")
      return json(
        { sent: 0, reason: result.outcome, error: result.error },
        502,
      );
    return json({
      sent: result.accepted,
      // True while Resend has no verified domain: the email then arrives only
      // at the address that owns the Resend account.
      from_test_address: result.sender === RESEND_TEST_SENDER,
    });
  }),
);
