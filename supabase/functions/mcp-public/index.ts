// Retired 2026-12-31. This was a second public MCP server beside the one the
// site publishes in /.well-known/mcp.json, web-mcp.json and /llms.txt
// (public-api/mcp). Nothing pointed here, and the two described the same
// tests and providers in different words. One server is kept. This answers
// 410 with its address, reads nothing and makes no request.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, mcp-session-id, mcp-protocol-version",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

Deno.serve((req) => {
  if (req.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });
  return new Response(
    JSON.stringify({
      error:
        "Retired 2026-12-31. Use the MCP server at https://clvuioagsgfadynuvodj.supabase.co/functions/v1/public-api/mcp",
    }),
    {
      status: 410,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    },
  );
});
