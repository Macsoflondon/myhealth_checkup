-- One retention rule for each log table, applied once a day.
-- (Platform audit of 30/12/2026: DB-3, DB-8, cc-operations-14, cc-security-22,
-- cc-security-26, edge-public-18, and mhc_manual_runs from CAT-20.)
--
-- Why. On 31/12/2026 production held 11 rows in audit_retention_policy, a
-- weekly job that applied them, and five more jobs that deleted from the same
-- tables: csp_reports, cron_run_log, protected_call_log and role_audit_log at
-- the same age, edge_function_logs at 30 days where its row said 90.
-- ai_operation_logs had a row that the function skipped. provider_test_history
-- (230,843 rows, 98 MB, about 1,332 new rows a day), scrape_runs,
-- security_scan_snapshots, provider_image_audit and mhc_manual_runs had no rule.
--
-- After this:
--   - audit_retention_policy is the one place that says how long a row stays,
--     for every table it names. Add a row and the daily job picks the table up.
--   - apply-audit-retention-daily (03:15 UTC) replaces six jobs.
--   - Each delete takes 5,000 rows at a time and at most 100,000 rows a table
--     a day. What is left goes the next day.
--   - Every rule is checked before the first delete. One bad rule stops the
--     run, deletes nothing, and the health check emails the reason.
--   - No session and no server function can write a rule. Only a migration can.
--   - A rule is 30 days or more.
--   - A security scan that found a change is kept, and so are the newest scan
--     (the next one is compared with it) and the newest image check.
-- Two tables keep their own job, because their period is counted in calendar
-- months or their job belongs to the AI OS: affiliate_clicks (24 months, as the
-- privacy policy states) and os_plugin_sync_log (90 days).
--
-- Who reads what is deleted, checked on 31/12/2026:
--   provider_test_history  mcp_price_movements(), up to 365 days back. The price
--     change list has its own table, provider_price_changes. 400 days covers both.
--   scrape_runs  the price sync screens and checks, days back. History rows
--     point at it (ON DELETE SET NULL), so it has the same 400 days.
--   security_scan_snapshots  SOC watch, up to 30 days back, and every change
--     not yet reviewed, however old.
--
-- LIVE DATA. What the first run deletes, counted on 31/12/2026 at 00:10 UTC.
-- Only rows that rules already live would delete, at the same age:
--   csp_reports              324 rows older than 30 days  (as Sunday's job would)
--   cron_run_log             108 rows older than 90 days  (as Sunday's job would)
--   web_vitals                71 rows older than 90 days  (as Sunday's job would)
--   protected_call_log         1 row older than 90 days   (as today's job would)
--   provider_test_history      0 rows: the oldest is of 21/07/2026, so the first
--                            delete is due on 25/08/2027
--   security_scan_snapshots    0 rows: the oldest is of 26/04/2026, so the first
--                            delete is due on 01/06/2027. The table grows by 96
--                            rows a day to about 38,400. 90 days would be enough
--                            for every reader, but would delete 2,285 rows at
--                            once, and that is the owner's decision.
--   scrape_runs                0 rows: the oldest is of 21/07/2026
--   provider_image_audit       0 rows: the oldest is of 19/05/2026
--   mhc_manual_runs            0 rows: the oldest is of 18/10/2026
--   ai_operation_logs          0 rows: the oldest is of 15/07/2026
--   edge_function_logs, role_audit_log, soc_incident_events, admin_activity_log,
--   audit_logs, alert_deliveries, health_queries (empty): 0 rows
--
-- Undo (rows already deleted do not come back):
--   select cron.unschedule('apply-audit-retention-daily');
--   put back apply_audit_retention() from 20260705200413 and the cleanup_* functions
--     from 20260515093408 (role_audit_log, protected_call_log), 20260619022242
--     (cron_run_log), 20260619020930 (csp_reports), 20251015171318 (old_health_queries)
--     and 20260705232217 (expired_recommendations), for the service role only;
--   select cron.unschedule('cleanup-expired-recommendations-daily');
--   drop policy "admins read retention policy" on public.audit_retention_policy;
--   create policy "admins manage retention policy" on public.audit_retention_policy for all to authenticated
--     using (has_role((select auth.uid()), 'admin'::app_role)) with check (has_role((select auth.uid()), 'admin'::app_role));
--   delete from public.audit_retention_policy where source in ('provider_test_history',
--     'scrape_runs', 'security_scan_snapshots', 'provider_image_audit', 'mhc_manual_runs', 'health_queries');
--   update public.audit_retention_policy set retention_days = 90 where source = 'edge_function_logs';
--   update public.audit_retention_policy set retention_days = 730 where source = 'ai_operation_logs';
--   alter table public.audit_retention_policy drop constraint audit_retention_policy_min_days;
--   grant insert, update, delete on public.audit_retention_policy to service_role;
--   schedule the six jobs named below again with their commands of 31/12/2026:
--     apply-audit-retention-weekly '15 3 * * 0', cleanup-csp-reports-weekly '15 3 * * 0',
--     cleanup-cron-log-weekly '30 3 * * 0', cleanup-protected-call-log '15 3 * * *',
--     cleanup-role-audit-log '30 3 * * *', cleanup-edge-function-logs-weekly '55 3 * * 0'.

-- The rules ------------------------------------------------------------------

insert into public.audit_retention_policy as p (source, time_column, retention_days, notes) values
  ('edge_function_logs', 'created_at', 30, 'Function runtime log'),
  ('ai_operation_logs', 'created_at', 400, 'AI calls: cost, time and outcome, no words. Some rows carry a user id'),
  ('provider_test_history', 'snapshot_at', 400, 'Price and detail of each test at each sync'),
  ('scrape_runs', 'started_at', 400, 'Price sync runs. provider_test_history points here, so keep the same period'),
  ('security_scan_snapshots', 'scanned_at', 400, 'Scans with no change. A scan that found a change is kept, and so is the newest'),
  ('provider_image_audit', 'checked_at', 400, 'Image checks. The newest check is kept however old'),
  ('mhc_manual_runs', 'requested_at', 400, 'Price syncs an admin asked for'),
  ('health_queries', 'created_at', 90, 'Personal health record, switched off: nothing is written yet')
on conflict (source) do update
  set time_column = excluded.time_column, retention_days = excluded.retention_days,
      notes = excluded.notes, updated_at = now()
  where (p.time_column, p.retention_days, p.notes)
    is distinct from (excluded.time_column, excluded.retention_days, excluded.notes);

alter table public.audit_retention_policy drop constraint if exists audit_retention_policy_min_days;
alter table public.audit_retention_policy
  add constraint audit_retention_policy_min_days check (retention_days >= 30);

comment on table public.audit_retention_policy is
  'How long each table keeps its rows. apply_audit_retention() deletes older ones daily. Written by migrations only. affiliate_clicks (24 months) and os_plugin_sync_log (90 days) have their own jobs.';

-- An admin reads the rules. A rule decides what is deleted, so nobody signed in
-- and no server function may write one.
drop policy if exists "admins manage retention policy" on public.audit_retention_policy;
drop policy if exists "admins read retention policy" on public.audit_retention_policy;
create policy "admins read retention policy" on public.audit_retention_policy
  for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
revoke insert, update, delete, truncate on public.audit_retention_policy
  from anon, authenticated, service_role;

-- The function ---------------------------------------------------------------

create or replace function public.apply_audit_retention()
returns table(source text, rows_deleted integer)
language plpgsql
security definer
set search_path to ''
as $function$
declare
  c_batch constant integer := 5000;
  c_batches constant integer := 20;
  -- Tables only the owner may change (public.biomarker_ddl_guard).
  c_locked constant text := '^(biomarker_hub|provider_test_biomarkers|known_scrape_junk_labels|biomarker_category_map|clinical_loinc_mappings|clinical_snomed_mappings)$';
  v_rule record;
  v_table regclass;
  v_leaf regclass;
  v_keep text;
  v_cut timestamptz;
  v_deleted integer;
  v_total integer;
  v_left integer;
begin
  -- Check every rule before the first delete.
  for v_rule in select p.* from public.audit_retention_policy p order by p.source loop
    v_table := to_regclass(format('public.%I', v_rule.source));
    if v_table is null then
      raise exception 'Retention rule %: there is no such table.', v_rule.source;
    end if;
    if v_rule.source ~ c_locked then
      raise exception 'Retention rule %: this table is locked.', v_rule.source;
    end if;
    if not exists (
      select 1 from pg_catalog.pg_attribute a
      where a.attrelid = v_table and a.attname = v_rule.time_column and not a.attisdropped
        and a.atttypid in ('timestamptz'::regtype, 'timestamp'::regtype, 'date'::regtype)
    ) then
      raise exception 'Retention rule %: % is not a date column of that table.', v_rule.source, v_rule.time_column;
    end if;
    -- A delete must not reach another table's rows.
    if exists (
      select 1 from pg_catalog.pg_constraint k
      where k.contype = 'f' and k.confrelid = v_table and k.confdeltype <> 'n'
    ) then
      raise exception 'Retention rule %: rows of another table depend on it.', v_rule.source;
    end if;
  end loop;

  -- By name, so provider_test_history goes before the scrape_runs it points at.
  for v_rule in select p.* from public.audit_retention_policy p order by p.source loop
    v_cut := now() - make_interval(days => v_rule.retention_days);
    v_total := 0;
    v_left := c_batches;
    v_keep := case v_rule.source
      when 'security_scan_snapshots' then
        ' and not t.has_diff and t.scanned_at < (select max(n.scanned_at) from public.security_scan_snapshots n)'
      when 'provider_image_audit' then
        ' and t.run_id is distinct from (select n.run_id from public.provider_image_audit n order by n.checked_at desc limit 1)'
      else '' end;

    -- A partitioned table is cleaned one partition at a time.
    for v_leaf in
      select r.relid from pg_catalog.pg_partition_tree(to_regclass(format('public.%I', v_rule.source))) r
      where r.isleaf
      union
      select c.oid::regclass from pg_catalog.pg_class c
      where c.oid = to_regclass(format('public.%I', v_rule.source)) and c.relkind = 'r'
      order by 1
    loop
      while v_left > 0 loop
        execute format(
          'delete from %s where ctid = any (array(select t.ctid from %s t where t.%I < $1%s limit $2))',
          v_leaf, v_leaf, v_rule.time_column, v_keep)
          using v_cut, c_batch;
        get diagnostics v_deleted = row_count;
        v_total := v_total + v_deleted;
        v_left := v_left - 1;
        exit when v_deleted < c_batch;
      end loop;
    end loop;

    source := v_rule.source;
    rows_deleted := v_total;
    return next;
  end loop;
end;
$function$;
revoke all on function public.apply_audit_retention() from public, anon, authenticated;
grant execute on function public.apply_audit_retention() to service_role;

-- The jobs -------------------------------------------------------------------

do $$
begin
  if to_regclass('cron.job') is null then return; end if;
  perform cron.unschedule(j.jobname) from cron.job j
  where j.jobname in ('apply-audit-retention-weekly', 'cleanup-csp-reports-weekly', 'cleanup-cron-log-weekly',
    'cleanup-protected-call-log', 'cleanup-role-audit-log', 'cleanup-edge-function-logs-weekly');
  -- One row for each row deleted, so cron_run_log shows how many went.
  perform cron.schedule('apply-audit-retention-daily', '15 3 * * *',
    $job$select public.run_logged_cleanup('apply-audit-retention', 'select 1 from public.apply_audit_retention() r, generate_series(1, r.rows_deleted)')$job$);
  -- recommendation_history sets its own end date on each row (90 days). Empty
  -- today: the personal health record is switched off.
  perform cron.schedule('cleanup-expired-recommendations-daily', '37 3 * * *',
    $job$select public.run_logged_cleanup('cleanup_expired_recommendations', 'delete from public.recommendation_history where data_retention_expiry < now()')$job$);
end $$;

-- The second copy of each rule. Nothing calls them now.
drop function if exists public.cleanup_csp_reports();
drop function if exists public.cleanup_cron_run_log();
drop function if exists public.cleanup_protected_call_log();
drop function if exists public.cleanup_role_audit_log();
drop function if exists public.cleanup_old_health_queries();
drop function if exists public.cleanup_expired_recommendations();
