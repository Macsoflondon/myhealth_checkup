/**
 * What a browser running the site's Supabase client may send to a function.
 * x-region is how that client asks for the database's region (see
 * src/lib/function-region.ts): without it here the browser refuses the call.
 */
export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version, x-retry-count, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
