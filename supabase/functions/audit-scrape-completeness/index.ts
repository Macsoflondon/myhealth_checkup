// Retired 2026-12-31. It was meant to report each provider's data gaps daily.
// No schedule, page or function called it, and it called a database
// function that does not exist. Platform health and the system health check
// report sync gaps.
// It answers 410, calls no AI service and reads or writes nothing.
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
      error: "Retired 2026-12-31. Platform health reports sync gaps now.",
    }),
    {
      status: 410,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    },
  );
});
