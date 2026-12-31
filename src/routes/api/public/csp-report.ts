import { createFileRoute } from "@tanstack/react-router";
import { summariseCspReports } from "../../../../supabase/functions/_shared/csp-sanitise";
import { limitedBytes } from "../../../../supabase/functions/_shared/limited-body";

/**
 * Receives Content-Security-Policy violation reports (legacy report-uri and
 * Reporting API report-to) on preview and local hosts. It only logs. Report
 * bodies are caller-supplied, so each URL is cut to scheme + host + path,
 * email-shaped text becomes "[email]" and every field is capped at 300
 * characters before anything is written.
 */
const MAX_BODY_BYTES = 16_384;

export const Route = createFileRoute("/api/public/csp-report")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = await limitedBytes(request, MAX_BODY_BYTES);
        if (!body) return new Response(null, { status: 413 });
        let parsed: unknown;
        try {
          parsed = JSON.parse(new TextDecoder().decode(body));
        } catch {
          return new Response(null, { status: 400 });
        }
        for (const s of summariseCspReports(parsed))
          console.warn(
            `[csp-violation] ${new Date().toISOString()} directive=${s.directive ?? "unknown"} blocked=${s.blockedUri ?? "unknown"} page=${s.documentUri ?? "unknown"}`,
          );
        return new Response(null, { status: 204 });
      },
    },
  },
});
