# Admin data helpers

- Crux Control reads cron jobs through `admin_cron_overview()` and web vitals through `mcp_web_vitals_summary()` (`src/api/supabase/control.api.ts`). Why: signed-in users cannot select from those tables.
- Search, Export and service-role-only reads go through the admin + aal2 server functions in `control-data.*`, with the fixed column lists in `control-data.ts`. Why: exports must hold no personal data and the check must run on the server.
- Search text is one parameterised value per column query, never part of a filter string.
- Test alerts go through `alert-test.functions.ts` (admin + aal2), which calls the alert sender with the server-only key. Why: the sender accepts the service role only, so a browser call is always refused.
- The test mapper page only suggests: `ai-test-mapper` answers `suggest` without writing, and `save` writes the ticked rows after a confirm, by the promotion job's own rules (`mapper.ts`). Why: one press used to write every match the AI scored 75 or more, with no link to the listing.
- The Promotion button runs `promote-provider-tests` through `promotion.functions.ts` (admin + aal2, server-only key, logged in `admin_activity_log`) and shows the job's counts. Why: the job accepts the service role only.

