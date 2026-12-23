import { createFileRoute } from "@tanstack/react-router";
import { getInFlightSnapshot, getRecentAborts } from "@/lib/abort-diagnostics";
import { secretsMatch } from "@/lib/server/secrets-match";

const notFound = () =>
  new Response("Not found", {
    status: 404,
    headers: { "cache-control": "no-store" },
  });

/**
 * Read-only trace of recent aborted socket closes, used to diagnose homepage
 * blank-screen reports. Every environment requires the
 * ABORT_DIAGNOSTICS_TOKEN secret, sent in the x-diagnostics-token header.
 * A token in the query string is ignored: request URLs are kept in edge and
 * hosting logs.
 */
export async function handleAbortDiagnostics(
  request: Request,
  token: string | undefined,
): Promise<Response> {
  const provided = request.headers.get("x-diagnostics-token");
  if (!token || !provided || !(await secretsMatch(provided, token))) {
    return notFound();
  }
  return Response.json(
    {
      generatedAt: new Date().toISOString(),
      inFlight: getInFlightSnapshot(),
      recentAborts: getRecentAborts(),
    },
    { headers: { "cache-control": "no-store" } },
  );
}

export const Route = createFileRoute("/api/public/diagnostics/aborts")({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleAbortDiagnostics(request, process.env["ABORT_DIAGNOSTICS_TOKEN"]),
    },
  },
});
