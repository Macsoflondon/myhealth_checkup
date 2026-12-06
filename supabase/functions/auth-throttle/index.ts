// Retired 06/12/2026. This endpoint used to record caller-reported sign-in
// failures in an email-plus-address bucket and return the bucket's state.
// Anyone on a shared network could fill another person's bucket and read it,
// so it now does nothing: no input is read, no database client is created.
// Sign-in limiting is Supabase Auth's native rate limit plus the browser
// lockout. Do not revive this without a verified, session-bound design.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

Deno.serve((req) => {
  if (req.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });
  return new Response(JSON.stringify({ error: "Gone" }), {
    status: 410,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
