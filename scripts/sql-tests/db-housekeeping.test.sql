-- Scenario checks for the housekeeping migrations. Run by run-db-housekeeping.sh.
\set ON_ERROR_STOP 1
create schema t;
create function t.ok(p_ok boolean, p_what text) returns void language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception 'FAIL: %', p_what; end if;
  raise notice 'ok: %', p_what;
end $$;
create function t.refusal(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then return sqlerrm;
end $$;
-- Runs a job as pg_cron would and returns its row of cron_run_log.
create function t.run_job(p_job text) returns public.cron_run_log language plpgsql as $$
declare v_id uuid; v_row public.cron_run_log;
begin
  execute (select command from cron.job where jobname = p_job) into v_id;
  select * into v_row from public.cron_run_log where id = v_id;
  return v_row;
end $$;

-- The jobs --------------------------------------------------------------------
select t.ok((select array_agg(jobname order by jobname) from cron.job) = array[
  'affiliate-clicks-retention', 'apply-audit-retention-daily', 'cleanup-cron-run-details-weekly',
  'cleanup-expired-recommendations-daily', 'cleanup-rate-limits-hourly', 'os-plugin-sync-log-retention'],
  'one job applies the rules, and the six second copies are gone');
select t.ok((select command from cron.job where jobname = 'affiliate-clicks-retention') like '%24 months%',
  'the published 24 months for clicks are untouched');
select t.ok((select count(*) = 0 from pg_proc where proname in ('cleanup_csp_reports', 'cleanup_cron_run_log',
  'cleanup_protected_call_log', 'cleanup_role_audit_log', 'cleanup_old_health_queries', 'cleanup_expired_recommendations')),
  'no function holds a second copy of a rule');

select t.ok((select array_agg(source || ' ' || time_column || ' ' || retention_days order by source) from public.audit_retention_policy
  where source in ('csp_reports', 'cron_run_log', 'web_vitals', 'protected_call_log')) = array[
  'cron_run_log started_at 90', 'csp_reports received_at 30', 'protected_call_log created_at 90', 'web_vitals created_at 90'],
  'the four rules that already have rows due keep their column and their days');
select t.ok((select retention_days = 400 from public.audit_retention_policy where source = 'security_scan_snapshots'),
  'a shorter period for security scans waits for the owner');

-- A row on each side of every cut ----------------------------------------------
do $$ declare r record; begin
  for r in select source, time_column, retention_days from public.audit_retention_policy
           where source not in ('cron_run_log', 'audit_logs', 'security_scan_snapshots', 'provider_image_audit') loop
    execute format('insert into public.%I (note, %I) values (''old'', now() - make_interval(days => $1) - interval ''1 minute''),
      (''kept'', now() - make_interval(days => $1) + interval ''1 minute'')', r.source, r.time_column) using r.retention_days;
  end loop;
end $$;
insert into public.cron_run_log (job_name, started_at, status) values
  ('old', now() - interval '91 days', 'success'), ('kept', now() - interval '89 days', 'success');
insert into public.audit_logs (action, table_name, created_at) values
  ('old', 'x', now() - interval '401 days'), ('kept', 'x', now() - interval '399 days');
insert into public.security_scan_snapshots (note, has_diff, acknowledged_at, scanned_at) values
  ('old', false, null, now() - interval '401 days'),
  ('kept: a change', true, null, now() - interval '500 days'),
  ('kept: a reviewed change', true, now(), now() - interval '500 days'),
  ('kept', false, null, now() - interval '399 days');
insert into public.provider_image_audit (note, run_id, checked_at) values
  ('old', '00000000-0000-0000-0000-00000000000a', now() - interval '401 days'),
  ('kept', '00000000-0000-0000-0000-00000000000b', now() - interval '399 days');
-- A history row that points at a run which goes.
insert into public.provider_test_history (note, snapshot_at, scrape_run_id)
  select 'kept', now() - interval '399 days', id from public.scrape_runs where note = 'old';

create temp table went as select * from t.run_job('apply-audit-retention-daily');
select t.ok((select status = 'success' from went), 'the daily job succeeds');
select t.ok((select rows_affected from went) = (select count(*) from public.audit_retention_policy),
  'its log row counts the rows deleted: one for each rule');
do $$ declare r record; v_old bigint; v_kept bigint; v_note text; begin
  for r in select source from public.audit_retention_policy order by source loop
    v_note := case r.source when 'cron_run_log' then 'job_name' when 'audit_logs' then 'action' else 'note' end;
    execute format('select count(*) filter (where %1$I = ''old''), count(*) filter (where %1$I like ''kept%%'') from public.%2$I', v_note, r.source)
      into v_old, v_kept;
    perform t.ok(v_old = 0 and v_kept >= 1, r.source || ': the old row went and the newer one stayed');
  end loop;
end $$;
select t.ok((select count(*) = 3 from public.security_scan_snapshots), 'a scan that found a change stays, reviewed or not');
select t.ok((select count(*) = 2 from public.provider_test_history) and
  exists (select 1 from public.provider_test_history where scrape_run_id is null and note = 'kept'),
  'a history row outlives the sync run it pointed at');
select t.ok((t.run_job('apply-audit-retention-daily')).rows_affected = 0, 'a second run deletes nothing');

-- The newest scan and the newest image check stay, however old.
truncate public.security_scan_snapshots, public.provider_image_audit;
insert into public.security_scan_snapshots (note, scanned_at) values ('older', now() - interval '600 days'), ('newest', now() - interval '500 days');
insert into public.provider_image_audit (note, run_id, checked_at) values
  ('older', '00000000-0000-0000-0000-00000000000a', now() - interval '900 days'),
  ('newest', '00000000-0000-0000-0000-00000000000b', now() - interval '800 days' - interval '1 minute'),
  ('newest', '00000000-0000-0000-0000-00000000000b', now() - interval '800 days');
select count(*) from public.apply_audit_retention() \g /dev/null
select t.ok((select array_agg(note) = array['newest'] from public.security_scan_snapshots), 'the scan the next one is compared with stays');
select t.ok((select array_agg(note) = array['newest', 'newest'] from public.provider_image_audit), 'the whole newest image check stays');
truncate public.security_scan_snapshots, public.provider_image_audit;
select t.ok((select count(*) > 0 from public.apply_audit_retention()), 'empty tables are fine');

-- Bounded batches ---------------------------------------------------------------
insert into public.provider_test_history (note, snapshot_at)
  select 'backlog', now() - interval '500 days' from generate_series(1, 100010);
select t.ok((select rows_deleted = 100000 from public.apply_audit_retention() where source = 'provider_test_history'),
  'one run deletes at most 100,000 rows of a table');
select t.ok((select rows_deleted = 10 from public.apply_audit_retention() where source = 'provider_test_history'),
  'and the next run takes the rest');

-- A table another migration adds, with a rule, needs nothing more -----------------
create table public.consumer_complaints (id bigserial primary key, note text, created_at timestamptz not null default now());
insert into public.audit_retention_policy (source, time_column, retention_days) values ('consumer_complaints', 'created_at', 731);
insert into public.consumer_complaints (note, created_at) values ('old', now() - interval '732 days'), ('kept', now() - interval '730 days');
select count(*) from public.apply_audit_retention() \g /dev/null
select t.ok((select array_agg(note) = array['kept'] from public.consumer_complaints), 'a new table is picked up by its rule alone');

-- A bad rule stops the run before it deletes anything ------------------------------
insert into public.admin_activity_log (note, created_at) values ('old', now() - interval '500 days');
create function t.run_with(p_source text, p_column text) returns text language plpgsql as $$
declare v public.cron_run_log;
begin
  insert into public.audit_retention_policy (source, time_column, retention_days) values (p_source, p_column, 30);
  v := t.run_job('apply-audit-retention-daily');
  delete from public.audit_retention_policy where source = p_source;
  return v.status || ': ' || v.error_message;
end $$;
select t.ok(t.run_with('no_such_table', 'created_at') = 'error: Retention rule no_such_table: there is no such table.', 'a rule for a missing table is named');
select t.ok(t.run_with('health_insights', 'created_at') like 'error: %created_at is not a date column of that table.', 'a rule on a missing column is named');
select t.ok(t.run_with('recommendation_history', 'note') like 'error: %note is not a date column%', 'a rule on a text column is named');
select t.ok(t.run_with('biomarker_hub', 'created_at') like 'error: %this table is locked.', 'a locked biomarker table is refused');
create table public.parent_rows (id int primary key, created_at timestamptz);
create table public.child_rows (parent_id int references public.parent_rows (id) on delete cascade);
select t.ok(t.run_with('parent_rows', 'created_at') like 'error: %rows of another table depend on it.', 'a table whose deletes would spread is refused');
select t.ok((select count(*) = 1 from public.admin_activity_log where note = 'old'), 'and nothing was deleted by those runs');
select t.ok(t.refusal($$insert into public.audit_retention_policy (source, retention_days) values ('web_vitals_2', 0)$$) is not null
  and t.refusal($$update public.audit_retention_policy set retention_days = 29 where source = 'admin_activity_log'$$) is not null,
  'no rule is under 30 days');

-- Who may write a rule -------------------------------------------------------------
insert into public.user_roles values ('00000000-0000-0000-0000-0000000000a1', 'admin');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","aal":"aal2"}', false) \g /dev/null
grant usage on schema t to authenticated, service_role;
set role authenticated;
select t.ok((select count(*) > 0 from public.audit_retention_policy), 'an admin reads the rules');
select t.ok(t.refusal('update public.audit_retention_policy set retention_days = 30') like 'permission denied%'
  and t.refusal('select public.apply_audit_retention()') like 'permission denied%', 'an admin session cannot change or run them');
reset role;
set role service_role;
select t.ok(t.refusal('update public.audit_retention_policy set retention_days = 30') like 'permission denied%'
  and t.refusal('delete from public.audit_retention_policy') like 'permission denied%', 'nor can a server function change them');
reset role;

-- The other clean-ups ----------------------------------------------------------------
insert into public.api_rate_limits values ('x', now() - interval '61 minutes'), ('x', now() - interval '59 minutes'),
  ('x-daily', now() - interval '26 hours'), ('x-daily', now() - interval '24 hours');
insert into public.affiliate_click_rate_limits values ('a', now() - interval '61 minutes'), ('b', now() - interval '59 minutes');
select t.ok((t.run_job('cleanup-rate-limits-hourly')).rows_affected = 3, 'the hourly job counts what it deleted from both tables');
select t.ok((select count(*) = 2 from public.api_rate_limits) and (select array_agg(ip_hash) = array['b'] from public.affiliate_click_rate_limits),
  'a counter still in its window stays, a daily one for 25 hours');
select t.ok((t.run_job('cleanup-rate-limits-hourly')).rows_affected = 0, 'and with nothing to do it says 0');
insert into cron.job_run_details (start_time, end_time) values (now() - interval '31 days', now() - interval '31 days'),
  (now() - interval '31 days', null), (now(), null), (now() - interval '29 days', now() - interval '29 days');
select t.ok((t.run_job('cleanup-cron-run-details-weekly')).rows_affected = 2, 'a run that never ended is deleted by its start');
select t.ok((select count(*) = 2 from cron.job_run_details), 'a run in progress stays');
insert into public.recommendation_history (note, data_retention_expiry) values ('old', now() - interval '1 minute'), ('kept', now() + interval '1 day'), ('kept', null);
select t.ok((t.run_job('cleanup-expired-recommendations-daily')).rows_affected = 1, 'a recommendation goes when its own end date passes');

-- Indexes ------------------------------------------------------------------------------
create function t.in_place() returns boolean language plpgsql as $$
declare v bigint;
begin
  v := pg_stat_get_xact_tuples_hot_updated('public.provider_tests'::regclass);
  update public.provider_tests set last_validated_at = clock_timestamp() where id = '00000000-0000-0000-0000-000000000001';
  return pg_stat_get_xact_tuples_hot_updated('public.provider_tests'::regclass) > v;
end $$;
select t.ok(t.in_place(), 'a sync that only stamps a row now updates it in place');
begin;
create index idx_provider_tests_last_validated_at on public.provider_tests (last_validated_at desc nulls last);
select t.ok(not t.in_place(), 'and with the old index it did not');
rollback;
select t.ok((select count(*) = 3 from pg_indexes where indexname in ('provider_image_audit_checked_at_idx',
  'provider_image_audit_run_id_idx', 'security_scan_snapshots_changes_idx')), 'the three new indexes are there');

-- Listed providers ------------------------------------------------------------------------
select t.ok(t.refusal($$insert into public.provider_tests (id, provider_id) values (gen_random_uuid(), 'thriva')$$) like '%provider_tests_listed_provider%'
  and t.refusal($$insert into public.provider_tests (id, provider_id) values (gen_random_uuid(), 'tuli-health')$$) like '%provider_tests_listed_provider%'
  and t.refusal($$insert into public.provider_test_mapping (provider_id) values ('thriva')$$) like '%provider_test_mapping_listed_provider%',
  'the catalogue refuses a provider that is not listed');
select t.ok(t.refusal($$insert into public.provider_tests (id, provider_id) values (gen_random_uuid(), 'sports-blood-tests')$$) is null,
  'and takes a listed one');
select t.ok((select count(*) = 2 and bool_and(convalidated) from pg_constraint where conname like '%_listed_provider')
  and not exists (select 1 from pg_constraint where conname like '%_valid_provider_id'), 'one list, checked against every row');
-- A database that holds an unlisted row keeps it.
begin;
alter table public.provider_test_mapping drop constraint provider_test_mapping_listed_provider;
insert into public.provider_test_mapping (provider_id) values ('thriva');
\set file `ls supabase/migrations/*_catalogue_takes_listed_providers_only.sql`
\i :file
select t.ok((select not convalidated from pg_constraint where conname = 'provider_test_mapping_listed_provider')
  and exists (select 1 from public.provider_test_mapping where provider_id = 'thriva'), 'an unlisted row already there does not stop the migration');
rollback;

-- Deleted profiles, and the author of an insight ----------------------------------------------
select set_config('request.jwt.claims', '', false) \g /dev/null
insert into public.user_profiles (id, first_name) values ('00000000-0000-0000-0000-0000000000b1', 'Private');
update public.user_profiles set first_name = 'Changed' where id = '00000000-0000-0000-0000-0000000000b1';
delete from public.user_profiles where id = '00000000-0000-0000-0000-0000000000b1';
select t.ok((select array_agg(action order by action) = array['DELETE', 'INSERT', 'UPDATE']
  from public.audit_logs where record_id = '00000000-0000-0000-0000-0000000000b1'), 'each change of a profile names the profile');
select t.ok((select new_data is null from public.audit_logs where action = 'DELETE'), 'and a delete does not copy what it deleted');
insert into auth.users values ('00000000-0000-0000-0000-0000000000c1'), ('00000000-0000-0000-0000-0000000000c2');
insert into public.health_insights (user_id, created_by) values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c2');
delete from auth.users where id = '00000000-0000-0000-0000-0000000000c2';
select t.ok((select created_by is null from public.health_insights), 'an insight outlives the account that created it');
delete from auth.users where id = '00000000-0000-0000-0000-0000000000c1';
select t.ok((select count(*) = 0 from public.health_insights), 'and still goes with the person it is about');

do $$ begin raise notice 'ALL PASSED'; end $$;
