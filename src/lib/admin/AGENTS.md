# Admin data helpers

- Crux Control reads cron jobs through `admin_cron_overview()` and web vitals through `mcp_web_vitals_summary()` (`src/api/supabase/control.api.ts`). Why: signed-in users cannot select from those tables.
- Search, Export and service-role-only reads go through the admin + aal2 server functions in `control-data.*`, with the fixed column lists in `control-data.ts`. Why: exports must hold no personal data and the check must run on the server.
- Search text is one parameterised value per column query, never part of a filter string.
- Test alerts go through `alert-test.functions.ts` (admin + aal2), which calls the alert sender with the server-only key. Why: the sender accepts the service role only, so a browser call is always refused.
- The test mapper page only suggests: `ai-test-mapper` answers `suggest` without writing, and `save` writes the ticked rows after a confirm, by the promotion job's own rules (`mapper.ts`). Why: one press used to write every match the AI scored 75 or more, with no link to the listing.
- The Promotion button runs `promote-provider-tests` through `promotion.functions.ts` (admin + aal2, server-only key, logged in `admin_activity_log`) and shows the job's counts. Why: the job accepts the service role only.
- Totals come from the database functions in `src/api/supabase/control-figures.api.ts`, never from adding up rows in the browser. Why: a read stops at 1,000 rows without saying so, and SOC watch showed 5 failures for a week that had 303.
- Turn a Supabase error into a sentence with `toReadError()` (`read-error.ts`) and render the result through `ReadState`. Why: supabase-js returns the error instead of throwing, so a dropped one looks like "nothing found". `src/lib/ci/__tests__/control-read-errors.test.ts` checks every file here.
- Say what a server button did with the functions in `audit-results.ts`, `link-check.ts` and `promotion-result.ts`. Why: an answer without figures must not read as success, and the link check answers before it has done anything.
- The Accreditation record tab reads `admin_provider_accreditations()` (`src/api/supabase/accreditationRecord.api.ts`) and has no form. Its "Visitors see" line is built by the public pages' own functions in `src/lib/provider-accreditation.ts`. Why: the record changes through a migration, and the tab must not disagree with the site.
