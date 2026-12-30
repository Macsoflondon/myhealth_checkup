// Retired 2026-12-30. This function counted listed tests with gaps and wrote
// an alert for each provider on every call. No cron job, screen or database
// function called it, it never wrote an alert, and it relied on a database
// function that does not exist (audit_backstop_data_status). The nightly check
// is scraper-health-check, and Biomarker validation lists the gaps.
// It answers 410 and reads and writes nothing.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve((req) => {
  if (req.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });
  return new Response(
    JSON.stringify({
      error:
        "Retired 2026-12-30. The nightly test count check is scraper-health-check.",
    }),
    {
      status: 410,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    },
  );
});
