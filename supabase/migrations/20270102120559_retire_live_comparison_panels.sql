-- The comparison panels job stops, and only the service role reads its table.
--
-- refresh-live-comparison-panels wrote prices into public.live_comparison_panels
-- every six hours. No page reads that table: /compare/results?panel= builds its
-- rows from the catalogue. When a listed test gave no total, a row kept its old
-- price beside a new check time, and anyone could read it with the public key. The
-- function now answers 410, so a job left behind would fail four times a day.
--
-- Read on live on 31/12/2026:
--   cron.job  refresh-live-comparison-panels-6h, 0 */6 * * *, active
--   pg_policies  "Public can view live comparison panels", permissive, for select
--                to public, using (true). It is the only policy.
--   privileges   anon: select, references, trigger, maintain. authenticated:
--                those and insert, update, delete, truncate.
--   26 rows
--
-- What changes: the job goes, and anon and authenticated lose every privilege and
-- the policy. The table, its rows, its triggers and the service role's access
-- stay. The health check forgets the job at its next run and sends no email.
--
-- To undo, after the function's old version is back:
--   select cron.schedule('refresh-live-comparison-panels-6h', '0 */6 * * *', $job$
--     SELECT public.call_edge_with_service_role(
--       'https://clvuioagsgfadynuvodj.supabase.co/functions/v1/refresh-live-comparison-panels',
--       '{}'::jsonb
--     );
--   $job$);
--   create policy "Public can view live comparison panels"
--     on public.live_comparison_panels for select using (true);
--   grant select, references, trigger, maintain on public.live_comparison_panels to anon;
--   grant all on public.live_comparison_panels to authenticated;
-- Tests: scripts/sql-tests/run-edge-public.sh

do $$
begin
  -- A preview copy can lack pg_cron, or the job.
  if to_regclass('cron.job') is null then return; end if;
  perform cron.unschedule(j.jobname) from cron.job j
  where j.jobname = 'refresh-live-comparison-panels-6h';
end $$;

drop policy if exists "Public can view live comparison panels" on public.live_comparison_panels;
revoke all on public.live_comparison_panels from public, anon, authenticated;

comment on table public.live_comparison_panels is
  'Retired 31/12/2026: nothing writes or reads these prices. Kept for the owner to delete. Service role only.';
