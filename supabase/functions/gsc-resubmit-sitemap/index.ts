// Hands the sitemap to Google Search Console again, through the Lovable
// connector gateway, for the property the connected account can manage
// (https://myhealthcheckup.co.uk/, not the www one).
//
// Called daily at 06:00 UTC by the cron job gsc-resubmit-sitemap-daily, and by
// an admin with two-step sign-in from Crux Control. ok is true only when Google
// took the sitemap. google holds what Search Console says about it, or null
// when that could not be read.
import { verifyAdminCaller } from "../_shared/admin-access.ts";
import { logProtectedCall, logRefusedCall } from "../_shared/audit.ts";
import {
  safeErrorMessage,
  withInvocationLog,
} from "../_shared/invocation-log.ts";
import {
  authAdminProbe,
  isServiceRoleCaller,
} from "../_shared/service-role-auth.ts";
import { googleMessage, sitemapStatus } from "./sitemap-status.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const GATEWAY = "https://connector-gateway.lovable.dev/google_search_console";
const PROPERTY = "https://myhealthcheckup.co.uk/";
const SITEMAP = "https://myhealthcheckup.co.uk/sitemap.xml";
const SITEMAP_URL = `${GATEWAY}/webmasters/v3/sites/${encodeURIComponent(PROPERTY)}/sitemaps/${encodeURIComponent(SITEMAP)}`;
const TIMEOUT_MS = 20_000;

const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status, headers: corsHeaders });

Deno.serve(
  withInvocationLog("gsc-resubmit-sitemap", async (req) => {
    if (req.method === "OPTIONS")
      return new Response("ok", { headers: corsHeaders });

    const authHeader = req.headers.get("Authorization") ?? "";
    const refusal = (await isServiceRoleCaller(
      authHeader,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
      authAdminProbe(Deno.env.get("SUPABASE_URL") ?? ""),
    ))
      ? null
      : await verifyAdminCaller(authHeader);
    if (refusal) {
      await logRefusedCall({ functionName: "gsc-resubmit-sitemap", req });
      return json({ error: refusal.error }, refusal.status);
    }
    await logProtectedCall({
      functionName: "gsc-resubmit-sitemap",
      status: "allowed",
      req,
    });

    const lovableKey = Deno.env.get("LOVABLE_API_KEY");
    const connectorKey = Deno.env.get("GOOGLE_SEARCH_CONSOLE_API_KEY");
    if (!lovableKey || !connectorKey)
      return json(
        {
          ok: false,
          error: `Search Console is not connected: ${lovableKey ? "GOOGLE_SEARCH_CONSOLE_API_KEY" : "LOVABLE_API_KEY"} is not set.`,
          status: null,
        },
        500,
      );
    const call = (method: "PUT" | "GET") =>
      fetch(SITEMAP_URL, {
        method,
        headers: {
          Authorization: `Bearer ${lovableKey}`,
          "X-Connection-Api-Key": connectorKey,
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });

    try {
      const submitted = await call("PUT");
      const answer = await submitted.text();
      if (!submitted.ok) {
        const reason = googleMessage(answer);
        return json(
          {
            ok: false,
            error: safeErrorMessage(
              `Google did not take the sitemap (HTTP ${submitted.status}${reason ? `: ${reason}` : ""}).`,
            ),
            status: submitted.status,
          },
          502,
        );
      }
    } catch (error) {
      console.error("sitemap submit failed", safeErrorMessage(error));
      return json(
        { ok: false, error: "Google could not be reached.", status: null },
        502,
      );
    }

    // The sitemap is with Google. Its status is extra: failing to read it does
    // not undo that.
    let google = null;
    try {
      const status = await call("GET");
      if (status.ok) google = sitemapStatus(await status.json());
      else await status.body?.cancel();
    } catch {
      console.error("sitemap status could not be read");
    }
    return json({
      ok: true,
      submitted_at: new Date().toISOString(),
      property: PROPERTY,
      sitemap: SITEMAP,
      google,
    });
  }),
);
