// Retired 2026-12-30. This function fetched a provider's product page for
// any visitor who asked, with no caller check, and returned what it read.
// The price syncs (mhc-*) now store every listed test's name, description
// and image, so the site reads provider_tests and nothing calls this.
// It answers 410 and makes no request.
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
        "Retired 2026-12-30. Test names, descriptions and images come from the price sync.",
    }),
    {
      status: 410,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    },
  );
});
