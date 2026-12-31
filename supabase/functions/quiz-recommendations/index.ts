// Retired 2026-12-31. It answered a health quiz with test suggestions written by Gemini.
// The test finder (ai-human-context) replaced it; no page, job or function
// called it, and it stayed open to anyone without a sign-in.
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
      error: "Retired 2026-12-31. The test finder answers quiz questions now.",
    }),
    {
      status: 410,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    },
  );
});
