// Retired 2026-12-30. This function read eight fixed Medichecks addresses and
// stored the first pound sign on each page as the test's price. Nothing called
// it. mhc-medichecks-sync reads every Medichecks price from the shop's own
// product data.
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
        "Retired 2026-12-30. Medichecks prices come from mhc-medichecks-sync.",
    }),
    {
      status: 410,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    },
  );
});
