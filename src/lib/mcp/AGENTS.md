# MCP servers

- Public edge rate limits (`mcp-public` here, and `supabase/functions/public-api`) count in the database through `public.rate_limit_hit`, keyed by an HMAC-SHA-256 of the trusted IP under the service-role key, and fail open with a warning. Why: in-memory counters are per isolate and never reach the limit; raw addresses must not be stored or logged.
- MCP Supabase clients read the public key through `publishableKey()` (`SUPABASE_PUBLISHABLE_KEY ?? SUPABASE_ANON_KEY`). Why: the Supabase edge runtime sets only the latter.
