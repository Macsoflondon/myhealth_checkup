# MCP servers

- Public edge rate limits (`mcp-public` here, and `supabase/functions/public-api`) count in the database through `public.rate_limit_hit`, keyed by an HMAC-SHA-256 of the trusted IP under the service-role key, and fail open with a warning. Why: in-memory counters are per isolate and never reach the limit; raw addresses must not be stored or logged.
- MCP Supabase clients read the public key through `publishableKey()` (`SUPABASE_PUBLISHABLE_KEY ?? SUPABASE_ANON_KEY`). Why: the Supabase edge runtime sets only the latter.
- Public MCP server lives in `src/lib/mcp/public.ts` and is generated into `supabase/functions/mcp-public`. It needs no sign-in, has seven read-only catalogue tools and allows 60 requests per minute per IP through a `Deno.serve` wrapper. Why: the SDK can't set sign-in per tool and has no middleware hook.
- The signed-in MCP server (`src/lib/mcp/index.ts` → `supabase/functions/mcp`) keeps OAuth, admin role checks and audit logging. Why: favourites and admin tools need a verified user.
