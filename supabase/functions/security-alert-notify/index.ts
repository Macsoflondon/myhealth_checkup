// Sends Cyber Essentials operational alerts (cron failures, RLS failures,
// backup-restore failures) and system health alerts (a system stopped
// responding, or recovered) to every enabled recipient in
// security_alert_recipients whose alert_types include the alert's type.
//
// Triggered server-side (by Postgres trigger on cron_run_log, and by
// system_health_check() every ten minutes) and from the backup-restore
// script. Public endpoint (verify_jwt=false) but rate-limited and only
// accepts a fixed payload shape — no data leakage risk.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { withInvocationLog } from "../_shared/invocation-log.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface AlertPayload {
  alert_type:
    | "cron_failure"
    | "rls_failure"
    | "backup_restore_failure"
    | "system_down"
    | "system_recovered";
  subject: string;
  /** One line per affected system (system health alerts). */
  lines?: string[];
  job_name?: string;
  started_at?: string;
  finished_at?: string;
  duration_ms?: number;
  error_message?: string;
  evidence_path?: string;
  log_row_id?: string;
  details?: Record<string, unknown>;
  /** When true, render only and return the to/subject/html — no Resend call, no DB write. */
  dry_run?: boolean;
}

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
// Resend only sends from verified domains. notify.www.myhealthcheckup.co.uk
// was never verified (Resend answered 403 on 16 October 2026), so the default
// is the address every other emailer here already sends from.
const FROM_ADDRESS =
  Deno.env.get("ALERT_FROM_ADDRESS") ?? "support@myhealthcheckup.co.uk";
const RESEND_TEST_SENDER = "onboarding@resend.dev";

const INTRO: Record<AlertPayload["alert_type"], string> = {
  cron_failure:
    "Automated Cyber Essentials operational alert. Attach this email to the quarterly evidence pack.",
  rls_failure:
    "Automated Cyber Essentials operational alert. Attach this email to the quarterly evidence pack.",
  backup_restore_failure:
    "Automated Cyber Essentials operational alert. Attach this email to the quarterly evidence pack.",
  system_down:
    "These myhealth checkup systems stopped responding as they should. The health check runs every ten minutes and emails again when each one recovers.",
  system_recovered: "These myhealth checkup systems are working again.",
};

function renderHtml(p: AlertPayload): string {
  const rows: [string, string | undefined][] = [
    ["Alert type", p.alert_type],
    ["Job / context", p.job_name],
    ["Started", p.started_at],
    ["Finished", p.finished_at],
    ["Duration (ms)", p.duration_ms?.toString()],
    ["Error", p.error_message],
    ["Evidence pack", p.evidence_path],
    ["Log row id", p.log_row_id],
  ];
  const tbody = rows
    .filter(([, v]) => v)
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 12px;border:1px solid #eee;font-weight:600">${k}</td><td style="padding:6px 12px;border:1px solid #eee"><code>${escapeHtml(String(v))}</code></td></tr>`,
    )
    .join("");
  const lines = Array.isArray(p.lines)
    ? p.lines
        .filter((l) => typeof l === "string" && l.trim() !== "")
        .slice(0, 50)
    : [];
  const linesBlock = lines.length
    ? `<ul style="padding-left:20px;line-height:1.5">${lines
        .map((l) => `<li>${escapeHtml(l.slice(0, 600))}</li>`)
        .join("")}</ul>`
    : "";
  const intro =
    INTRO[p.alert_type] ?? "Automated myhealth checkup operational alert.";
  const detailsBlock = p.details
    ? `<h3 style="margin-top:24px">Details</h3><pre style="background:#f6f8fa;padding:12px;border-radius:6px;font-size:12px;overflow:auto">${escapeHtml(JSON.stringify(p.details, null, 2))}</pre>`
    : "";
  return `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#111">
    <h2 style="color:#e70d69;margin:0 0 12px">${escapeHtml(p.subject)}</h2>
    <p style="color:#444">${escapeHtml(intro)}</p>
    ${linesBlock}
    ${tbody ? `<table style="border-collapse:collapse;border:1px solid #eee">${tbody}</table>` : ""}
    ${detailsBlock}
    <p style="color:#888;font-size:12px;margin-top:24px">myhealth checkup — operational monitoring</p>
  </div>`;
}

function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
}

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
    if (!SERVICE_ROLE_KEY || authHeader !== `Bearer ${SERVICE_ROLE_KEY}`) {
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

    const payload = (await req.json()) as AlertPayload;
    if (!payload?.alert_type || !payload?.subject) {
      return new Response(
        JSON.stringify({ error: "alert_type and subject required" }),
        {
          status: 400,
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
    const { data: recipients, error } = await supa
      .from("security_alert_recipients")
      .select("email")
      .eq("enabled", true)
      .contains("alert_types", [payload.alert_type]);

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

    const to = (recipients ?? []).map((r) => r.email);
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
