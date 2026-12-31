// Retired 2026-12-31. No page, job or other function called this. It sent a
// signed-in caller's answers to an AI model with no limit on use and passed
// the model's own prices and health advice back unchecked. The test finder
// (ai-human-context) does the job: it suggests listed tests only, and checks
// every word. This answers 410, reads nothing and makes no request.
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
        "Retired 2026-12-31. The test finder suggests tests from the listed catalogue.",
    }),
    {
      status: 410,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    },
  );
});
