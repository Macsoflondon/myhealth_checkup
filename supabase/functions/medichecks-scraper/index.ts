// Retired 2026-12-30. This was the first Medichecks scraper. With the service
// key it could still write old-rule prices over the live listings. Nothing
// called it. mhc-medichecks-sync keeps every Medichecks listing up to date.
// It answers 410, reads no page and writes nothing.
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
        "Retired 2026-12-30. Medichecks listings come from mhc-medichecks-sync.",
    }),
    {
      status: 410,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    },
  );
});
