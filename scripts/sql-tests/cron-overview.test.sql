-- Scenarios for admin_cron_overview() (migration 20261230160000). The old
-- definition is loaded beside it as admin_cron_overview_old(), and the two
-- must agree on every row. Raises on the first wrong answer.
create function pg_temp.as_user(p_admin boolean, p_aal text) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', case when p_admin then '00000000-0000-0000-0000-000000000001'
                else '00000000-0000-0000-0000-000000000002' end,
    'aal', p_aal)::text, false);
end $$;
create function pg_temp.check_that(p_ok boolean, p_label text) returns void
language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception 'FAIL %', p_label; end if;
  raise notice 'ok: %', p_label;
end $$;
create function pg_temp.refused(p_sql text) returns boolean
language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when insufficient_privilege then
  return true;
end $$;
insert into public.user_roles values ('00000000-0000-0000-0000-000000000001', 'admin');
select pg_temp.as_user(true, 'aal2');

-- No job and no run: an empty list, not an error.
select pg_temp.check_that((select count(*) from public.admin_cron_overview()) = 0, 'no job gives an empty list');

insert into cron.job (jobid, jobname, schedule, command, active) values
  (1, 'every-minute', '* * * * *', 'select 1', true),
  (2, 'weekly', '0 3 * * 1', 'select 1', true),
  (3, 'never-ran', '0 4 * * *', 'select 1', false),
  (4, 'running-now', '*/10 * * * *', 'select 1', true),
  (5, 'ran-long-ago', '0 5 1 * *', 'select 1', true);

-- runid rises with the start time, as in pg_cron.
insert into cron.job_run_details (jobid, status, start_time, end_time, return_message)
select 5, 'failed', now() - interval '20 days', now() - interval '20 days' + interval '1 second', 'too old to count'
union all
select 1, 'succeeded', t, t + interval '250 milliseconds', '1 row'
from generate_series(now() - interval '9 days', now() - interval '2 days', interval '7 minutes') t
order by 3;
insert into cron.job_run_details (jobid, status, start_time, end_time, return_message) values
  (2, 'failed', now() - interval '6 days', now() - interval '6 days' + interval '2 seconds', repeat('x', 400)),
  (1, 'failed', now() - interval '30 hours', now() - interval '30 hours' + interval '1 second', 'older failure'),
  (1, 'succeeded', now() - interval '23 hours', now() - interval '23 hours' + interval '100 milliseconds', '1 row'),
  (1, 'failed', now() - interval '5 hours', now() - interval '5 hours' + interval '300 milliseconds', 'newest failure'),
  (1, 'succeeded', now() - interval '1 hour', now() - interval '1 hour' + interval '200 milliseconds', '1 row'),
  (4, 'succeeded', now() - interval '20 minutes', now() - interval '20 minutes' + interval '4 seconds', '1 row'),
  (4, 'running', now() - interval '1 minute', null, null);

create temp table answer as select * from public.admin_cron_overview();

select pg_temp.check_that((select count(*) from answer) = 5, 'one row for each job');
select pg_temp.check_that((select array_agg(jobname) from answer) = array['every-minute', 'never-ran', 'ran-long-ago', 'running-now', 'weekly'], 'jobs are in name order');
select pg_temp.check_that((select (runs_24h, failures_24h) = (3::bigint, 1::bigint) from answer where jobname = 'every-minute'), 'counts cover the last 24 hours only');
select pg_temp.check_that((select last_status = 'succeeded' and last_duration_ms = 200 and last_error = 'newest failure' from answer where jobname = 'every-minute'), 'latest status, duration and failure are the newest of each');
select pg_temp.check_that((select avg_duration_ms_24h = 200 from answer where jobname = 'every-minute'), 'the average covers the last 24 hours');
select pg_temp.check_that((select last_status = 'failed' and runs_24h = 0 and length(last_error) = 300 and last_run_at > now() - interval '7 days' from answer where jobname = 'weekly'), 'a weekly job keeps its last run, with the error cut to 300 characters');
select pg_temp.check_that((select runs_24h = 0 and failures_24h = 0 and last_status is null and last_run_at is null and last_duration_ms is null and last_error is null and not active from answer where jobname = 'never-ran'), 'a job that never ran shows zeros and blanks');
select pg_temp.check_that((select last_status = 'running' and last_duration_ms = 4000 and runs_24h = 2 from answer where jobname = 'running-now'), 'a run in progress is the latest status, and the duration is the last finished run''s');
select pg_temp.check_that((select last_status is null and last_run_at is null and last_error is null from answer where jobname = 'ran-long-ago'), 'a run older than eight days is left out');

-- The same rows as the definition it replaces.
select pg_temp.check_that(
  not exists (select * from public.admin_cron_overview_old() except select * from public.admin_cron_overview())
  and not exists (select * from public.admin_cron_overview() except select * from public.admin_cron_overview_old()),
  'the answer equals the old definition''s on the scenario data');

-- And on 6,000 runs with mixed statuses, unfinished runs and old rows.
truncate cron.job_run_details restart identity;
insert into cron.job_run_details (jobid, status, start_time, end_time, return_message)
select 1 + (i % 5),
       (array['succeeded', 'succeeded', 'succeeded', 'failed', 'running'])[1 + (i * 7 % 5)],
       s.t,
       case when i * 7 % 5 = 4 then null else s.t + make_interval(secs => (i % 13) / 4.0) end,
       case when i * 7 % 5 = 3 then 'error ' || i end
from generate_series(1, 6000) i
cross join lateral (select now() - interval '12 days' + i * interval '172 seconds' as t) s
order by s.t;
select pg_temp.check_that(
  not exists (select * from public.admin_cron_overview_old() except select * from public.admin_cron_overview())
  and not exists (select * from public.admin_cron_overview() except select * from public.admin_cron_overview_old()),
  'the answer equals the old definition''s on 6,000 mixed runs');
select pg_temp.check_that((select sum(runs_24h) from public.admin_cron_overview()) between 440 and 500, 'the mixed data has about 470 runs in the last day');

-- Only an admin with two-step sign-in may read it.
select pg_temp.as_user(true, 'aal1');
select pg_temp.check_that(pg_temp.refused('select * from public.admin_cron_overview()'), 'an admin without two-step sign-in is refused');
select pg_temp.as_user(false, 'aal2');
select pg_temp.check_that(pg_temp.refused('select * from public.admin_cron_overview()'), 'a user who is not an admin is refused');
select pg_temp.check_that(
  not has_function_privilege('anon', 'public.admin_cron_overview()', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.admin_cron_overview()', 'EXECUTE'), 'visitors cannot call it, signed-in users reach the check');
do $$ begin raise notice 'ALL PASSED'; end $$;
