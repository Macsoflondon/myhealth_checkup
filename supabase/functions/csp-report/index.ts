// Cyber Essentials: CSP violation report sink.
// Accepts application/csp-report and application/reports+json.
// Limited by network, payload capped, never reflects input back.
// A browser sends reports from every page, on any origin the policy covers,
// and reads no answer, so this endpoint alone keeps "*".
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { summariseCspReports } from "../_shared/csp-sanitise.ts";
import {
  safeErrorMessage,
  withInvocationLog,
} from "../_shared/invocation-log.ts";
import { limitedBytes } from "../_shared/limited-body.ts";
import {
  GLOBAL_CLIENT_KEY,
  ipRateKey,
  rateLimitAdd,
  UNKNOWN_CLIENT_KEY,
} from "../_shared/rate-limit.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const MAX_BODY_BYTES = 16_384;
/** Stored rows from one network, not requests: a request may bring 20. */
const MAX_REPORTS_PER_HOUR = 200;
const MAX_ROWS_PER_REQUEST = 20;
/**
 * Stored rows from every network together. One caller can hold thousands of
 * IPv6 networks, so the limit above alone does not bound the table. The
 * busiest day on record (27/11/2026) brought 323 reports.
 */
const MAX_REPORTS_PER_HOUR_IN_ALL = 2000;

Deno.serve(
  withInvocationLog(
    "csp-report",
    async (req) => {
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

        // A stated length over the limit is refused before anything is read,
        // and a body that states none is dropped once it passes the limit.
        const body = await limitedBytes(req, MAX_BODY_BYTES);
        if (!body) {
          return new Response(null, { status: 413, headers: corsHeaders });
        }

        let parsed: unknown;
        try {
          parsed = JSON.parse(new TextDecoder().decode(body));
        } catch {
          return new Response(null, { status: 400, headers: corsHeaders });
        }

        const reports = summariseCspReports(parsed, MAX_ROWS_PER_REQUEST);
        const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
        const supabase = createClient(
          Deno.env.get("SUPABASE_URL")!,
          serviceKey,
        );

        // The network's keyed hash, for the limit and for the stored rows. The
        // address itself is kept nowhere.
        const network = await ipRateKey(req.headers, serviceKey);
        // A body that holds no report still counts as one. A count that cannot
        // be read throws, and the answer is 500: with no limit in force nothing
        // may be stored, and a table that fails has to show in the call log.
        const amount = Math.max(1, reports.length);
        // The shared limit is only spent by a network within its own.
        const allowed =
          (await rateLimitAdd(
            supabase,
            "csp-report",
            network,
            MAX_REPORTS_PER_HOUR,
            3600,
            amount,
          )) &&
          (await rateLimitAdd(
            supabase,
            "csp-report-all",
            GLOBAL_CLIENT_KEY,
            MAX_REPORTS_PER_HOUR_IN_ALL,
            3600,
            amount,
          ));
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
        if (reports.length > 0) {
          const { error } = await supabase.from("csp_reports").insert(
            reports.map((r) => ({
              ip_address: network === UNKNOWN_CLIENT_KEY ? null : network,
              // Nothing reads the browser's name, so it is not kept.
              user_agent: null,
              report: {
                "violated-directive": r.directive,
                "blocked-uri": r.blockedUri,
                "document-uri": r.documentUri,
                disposition: r.disposition,
              },
              document_uri: r.documentUri,
              violated_directive: r.directive,
              blocked_uri: r.blockedUri,
            })),
          );
          if (error) throw new Error("the reports could not be stored");
        }

        return new Response(null, { status: 204, headers: corsHeaders });
      } catch (error) {
        console.error("[csp-report]", safeErrorMessage(error));
        return new Response(null, { status: 500, headers: corsHeaders });
      }
    },
    "visitors",
  ),
);
