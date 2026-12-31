// Retired 2026-12-31. This function copied prices into
// public.live_comparison_panels every six hours. No page read that table, and a
// row kept its old price when its test gave no total. The comparison pages read
// the catalogue itself. This answers 410, reads nothing and writes nothing.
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
        "Retired 2026-12-31. The comparison pages read prices from the catalogue.",
    }),
    {
      status: 410,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    },
  );
});
