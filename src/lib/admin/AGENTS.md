# Admin data helpers

- Crux Control reads cron jobs through `admin_cron_overview()` and web vitals through `mcp_web_vitals_summary()` (`src/api/supabase/control.api.ts`). Why: signed-in users cannot select from those tables.
- Search, Export and service-role-only reads go through the admin + aal2 server functions in `control-data.*`, with the fixed column lists in `control-data.ts`. Why: exports must hold no personal data and the check must run on the server.
- Search text is one parameterised value per column query, never part of a filter string.
