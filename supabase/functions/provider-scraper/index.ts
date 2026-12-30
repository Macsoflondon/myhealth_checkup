// Retired 2026-12-30. With the service key this function switched off every
// listed test of a provider and stored tests and prices typed into its code in
// their place. Nothing called it. The price syncs (mhc-*) keep listings up to
// date from each provider's own site.
// It answers 410 and writes nothing.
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
        "Retired 2026-12-30. Listings come from the price syncs, never from values typed into code.",
    }),
    {
      status: 410,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    },
  );
});
