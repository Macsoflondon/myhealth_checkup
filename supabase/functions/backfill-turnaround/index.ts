// Retired 2026-12-30. This one-off job took the first number followed by
// "hours" or "days" in a test's description as its result time, so "Fast for 8
// hours before your test" became results in 8 hours. Nothing called it. The
// price syncs (mhc-*) store the result time each provider states.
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
        "Retired 2026-12-30. Result times come from the price syncs, never from numbers found in a description.",
    }),
    {
      status: 410,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    },
  );
});
