// Sends operational alerts to the enabled recipients in
// security_alert_recipients whose alert_types include the alert's type:
// cron_failure, rls_failure, backup_restore_failure, system_down,
// system_recovered and soc_incident_opened (rules in ./alerts.ts). A
// test_alert goes only to the one enabled recipient named by recipient_id.
//
// Auth: service role bearer only (verify_jwt = false, checked in ./auth.ts:
// this function's own key, or another key the Auth admin API accepts). Called
// by Postgres (the cron_run_log trigger, private.alert_failed_cron_runs and
// system_health_check), by soc-cluster, by the backup-restore script and by
// the site's admin server function for test alerts. Never by a browser.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import { authAdminProbe, isServiceRoleCaller } from "./auth.ts";
import {
  type AlertPayload,
  isSupersededIncidentPayload,
  payloadProblem,
  type RecipientRow,
  recipientsFor,
  renderHtml,
  TEST_ALERT_TYPE,
} from "./alerts.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
// Resend only sends from verified domains. notify.www.myhealthcheckup.co.uk
// was never verified (Resend answered 403 on 16 October 2026), so the default
// is the address every other emailer here already sends from.
const FROM_ADDRESS =
  Deno.env.get("ALERT_FROM_ADDRESS") ?? "support@myhealthcheckup.co.uk";
const RESEND_TEST_SENDER = "onboarding@resend.dev";

Deno.serve(
  withInvocationLog("security-alert-notify", async (req) => {
  if (req.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });

  try {
    // Require service-role bearer auth — internal-only endpoint called by
    // Postgres triggers and CI scripts. Blocks unauthenticated callers from
    // spamming admin inboxes or social-engineering staff via attacker-
    // controlled subject/error_message fields.
    const authHeader = req.headers.get("Authorization") ?? "";
    if (
      !(await isServiceRoleCaller(
        authHeader,
        SERVICE_ROLE_KEY,
        authAdminProbe(SUPABASE_URL),
      ))
    ) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!RESEND_API_KEY) {
      return new Response(
        JSON.stringify({ error: "RESEND_API_KEY not configured" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    let payload: AlertPayload;
    try {
      payload = (await req.json()) as AlertPayload;
    } catch {
      payload = null as unknown as AlertPayload;
    }
    const problem = payloadProblem(payload);
    if (problem) {
      return new Response(JSON.stringify({ error: problem }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (isSupersededIncidentPayload(payload)) {
      return new Response(
        JSON.stringify({ sent: 0, reason: "incident emails come from soc-cluster" }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    // Dry-run path: render only, do not query DB or call Resend.
    if (payload.dry_run) {
      const html = renderHtml(payload);
      return new Response(
        JSON.stringify({
          dry_run: true,
          to: ["dry-run@example.test"],
          subject: payload.subject,
          html,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const supa = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
    // A test alert reads the one chosen recipient; every other alert reads
    // the enabled recipients routed to its type.
    const lookup = supa
      .from("security_alert_recipients")
      .select("id, email, enabled, alert_types")
      .eq("enabled", true);
    const { data: recipients, error } =
      payload.alert_type === TEST_ALERT_TYPE
        ? await lookup.eq("id", payload.recipient_id ?? "")
        : await lookup.contains("alert_types", [payload.alert_type]);

    if (error) {
      console.error("recipient lookup failed", error);
      return new Response(
        JSON.stringify({ error: "recipient lookup failed" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const to = recipientsFor(payload, (recipients ?? []) as RecipientRow[]);
    if (to.length === 0) {
      console.warn("no recipients configured for", payload.alert_type);
      return new Response(
        JSON.stringify({ sent: 0, reason: "no recipients" }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const html = renderHtml(payload);

    const send = (from: string) =>
      fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${RESEND_API_KEY}`,
        },
        body: JSON.stringify({
          from: `MHC Alerts <${from}>`,
          to,
          subject: payload.subject,
          html,
        }),
      });

    let resp = await send(FROM_ADDRESS);
    let body = await resp.text();
    // Until a sending domain is verified in Resend, it rejects every other
    // sender with 403. Its own test sender still reaches the Resend account
    // owner's inbox, so an alert is not lost while the domain is set up.
    if (resp.status === 403 && /domain is not verified/i.test(body)) {
      console.warn(
        "alert sender domain not verified; using Resend's test sender",
      );
      resp = await send(RESEND_TEST_SENDER);
      body = await resp.text();
    }
    if (!resp.ok) {
      console.error("resend failed", resp.status, body);
      return new Response(
        JSON.stringify({ error: "send failed", status: resp.status, body }),
        {
          status: 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    return new Response(
      JSON.stringify({ sent: to.length, resend: JSON.parse(body) }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  } catch (e) {
    console.error("security-alert-notify error", e);
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  }),
);
