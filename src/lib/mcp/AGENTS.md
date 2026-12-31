# MCP server for signed-in accounts

- `index.ts` is bundled into `supabase/functions/mcp/index.ts` by the plugin in `vite.config.ts` on every build and dev start. Change the source, never the bundle, and commit both.
- The public server is `supabase/functions/public-api` (`/mcp`), not here.
- Every tool is wrapped in `limitPerUser` (`user-limit.ts`): 60 calls a minute for one account, counted by `public.rate_limit_hit` under a keyed hash of the account's id. A counter that is down lets the call through with a warning. Why: a signed-in caller had no limit, and each refused admin call writes a log row.
- A tool answers a fault with `failRead`, one fixed sentence; the fault goes to the function's log and, for an admin tool, to the audit row. Never `fail(error.message)`: `src/lib/mcp/__tests__/tool-errors.test.ts` refuses it. Why: database error text reached anonymous callers.
- A read that could hold more than 1,000 rows pages through `allRows` or counts with `{ count: "exact" }`. Why: the database's REST service cuts at 1,000 without saying so, and a cut count read as exact.
- MCP Supabase clients read the public key through `publishableKey()` (`SUPABASE_PUBLISHABLE_KEY ?? SUPABASE_ANON_KEY`). Why: the Supabase edge runtime sets only the latter.
