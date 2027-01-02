// For an uptime service outside this project. Every other watcher runs inside
// pg_cron: when the scheduler stops, none of them can say so.
//
// It keeps no call log on purpose (UNLOGGED_FUNCTIONS in
// src/lib/admin/function-call-logs.ts): a watch adds a row for each poll, and its
// 503 is the message, not a fault of this function.
import { createClient } from "npm:@supabase/supabase-js@2";
import { healthCheckAge } from "./handler.ts";

Deno.serve((req) => {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !key)
    return new Response(JSON.stringify({ error: "Not configured." }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  const client = createClient(url, key, { auth: { persistSession: false } });
  return healthCheckAge(req, {
    client,
    secret: key,
    newestCheck: async () => {
      const { data, error } = await client
        .from("system_health_state")
        .select("last_checked_at")
        .order("last_checked_at", { ascending: false })
        .limit(1)
        .abortSignal(AbortSignal.timeout(8_000));
      if (error) throw new Error("system_health_state could not be read");
      return (
        (data as Array<{ last_checked_at: string }>)[0]?.last_checked_at ?? null
      );
    },
  });
});
