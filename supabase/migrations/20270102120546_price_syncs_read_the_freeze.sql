-- The price syncs read the emergency freeze in Crux Control, Clinical safety.
--
-- Why: the button wrote a row to engine_freezes, and nothing read that table
-- (searched on 31/12/2026: no function, trigger, job or server function). An
-- admin who pressed it in an incident stopped nothing. engine_freezes and
-- engine_runs held no row that day.
--
-- What it adds: public.price_syncs_frozen(), true while the row for '*' is
-- active. The shared check every price sync makes before it does anything
-- (supabase/functions/_shared/mhc-auth.ts) asks it, and a frozen sync answers
-- 423 and reads and writes nothing. The function names no reason and no admin.
-- Until this migration has run, or when it cannot be read, a sync carries on.
--
-- Live data: none changed. No freeze is active, so no sync stops.
--
-- Undo: drop function public.price_syncs_frozen();  -- the syncs then carry on
-- Tests: scripts/sql-tests/run-cc-operations.sh

create or replace function public.price_syncs_frozen()
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select exists (
    select 1 from public.engine_freezes f where f.path = '*' and f.active);
$function$;

comment on function public.price_syncs_frozen() is
  'True while an admin has frozen the price syncs in Crux Control, Clinical safety. Each sync asks before it reads or writes.';
revoke all on function public.price_syncs_frozen() from public, anon, authenticated;
grant execute on function public.price_syncs_frozen() to service_role;
