import { clientIp as trustedClientIp } from "../_shared/client-ip.ts";
// Cyber Essentials: CSP violation report sink.
// Accepts application/csp-report and application/reports+json.
// Rate-limited per IP, payload capped, never reflects input back.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { summariseCspReports } from "../_shared/csp-sanitise.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import { ipRateKey, rateLimitHit } from "../_shared/rate-limit.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const MAX_BODY_BYTES = 16_384;
const MAX_REPORTS_PER_HOUR = 200;

const MAX_ROWS_PER_REQUEST = 20;

Deno.serve(
  withInvocationLog("csp-report", async (req) => {
    if (req.method === "OPTIONS")
      return new Response("ok", { headers: corsHeaders });
    if (req.method !== "POST") {
      return new Response(null, { status: 405, headers: corsHeaders });
    }

    try {
      const ct = (req.headers.get("content-type") ?? "").toLowerCase();
      if (
        !ct.includes("csp-report") &&
        !ct.includes("reports+json") &&
        !ct.includes("application/json")
      ) {
        return new Response(null, { status: 415, headers: corsHeaders });
      }

      const raw = await req.text();
      if (raw.length > MAX_BODY_BYTES) {
        return new Response(null, { status: 413, headers: corsHeaders });
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return new Response(null, { status: 400, headers: corsHeaders });
      }

      const supabase = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      );

      // Kept with each stored report, which only admins can read.
      const ip = trustedClientIp(req.headers) ?? "unknown";

      // At most 200 an hour from one address, counted by the shared counter
      // under a keyed hash of the address. Until 30/12/2026 this function
      // wrote the address itself to api_rate_limits, and two requests at the
      // same moment could both pass. A counter that cannot be read lets the
      // report through: reports are how a fault in the policy is seen.
      let allowed = true;
      try {
        allowed = await rateLimitHit(
          supabase,
          "csp-report",
          await ipRateKey(
            req.headers,
            Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
          ),
          MAX_REPORTS_PER_HOUR,
          3600,
        );
      } catch {
        console.error("[csp-report] the rate limit could not be read");
      }
      if (!allowed) {
        return new Response(null, { status: 429, headers: corsHeaders });
      }

      // Persist to csp_reports (admin-readable, service-role writable), one
      // row per violation. Legacy report-uri posts one {"csp-report": {...}}
      // object with kebab-case keys; the Reporting API (report-to, used by
      // Chromium) posts an array of {type, body: {...}} with camelCase keys.
      // Both are normalised so SOC Watch and soc-cluster, which read
      // violated_directive / blocked_uri / document_uri, see every browser.
      // Report bodies are caller-supplied, so only the reduced fields are
      // stored: URLs as scheme + host + path, emails redacted, 300 characters
      // each. The raw report is never written.
      const rows = summariseCspReports(parsed, MAX_ROWS_PER_REQUEST).map(
        (r) => ({
          ip_address: ip,
          user_agent: req.headers.get("user-agent")?.slice(0, 512) ?? null,
          report: {
            "violated-directive": r.directive,
            "blocked-uri": r.blockedUri,
            "document-uri": r.documentUri,
            disposition: r.disposition,
          },
          document_uri: r.documentUri,
          violated_directive: r.directive,
          blocked_uri: r.blockedUri,
        }),
      );
      if (rows.length > 0) {
        await supabase.from("csp_reports").insert(rows);
      }

      return new Response(null, { status: 204, headers: corsHeaders });
    } catch {
      return new Response(null, { status: 500, headers: corsHeaders });
    }
  }),
);
