-- One place that says whether each scheduled job did its work.
--
-- What was wrong: pg_cron reports "succeeded" once a job's SQL has run. For a
-- job that calls a function that only means the request was queued. The call can
-- then be refused, be cut off or do nothing, and no alert looked at that:
-- scrape-popular-tests never finished on six mornings in December, the Lola
-- sync recorded 16 empty runs as good (10 to 14 December), and the link check
-- could not check Lola's 95 links from 18 December.
--
-- private.scheduled_job_outcomes() reads what really happened (function log,
-- sync runs, link check runs, logged clean-ups, blog posts, feed copies). The
-- health check (next migration) is its only caller and sends the email.
--
-- Also here: a failed clean-up loses no log row, the fifth refused call in 15
-- minutes is no longer lost, and a job failure is emailed once, not three times.
--
-- Live rows changed: system_health_state gets last_run_at on its 48 cron rows.
-- Undo: put back system_health_check() first (see the next migration), then drop
-- the two private functions and the two columns, put back run_logged_cleanup()
-- from 20260619022251, take the last two types off the scraper_alerts check, and
-- run the CREATE TRIGGER from 20260619022920 again.
-- Tests: scripts/sql-tests/run-system-health.sh

-- 1. The longest time a schedule may go without starting. Null for a pattern we
-- do not use, which then gets no "did not start" check.
create or replace function private.cron_longest_gap(p_schedule text)
returns interval
language plpgsql
immutable
set search_path = ''
as $$
declare
  f text[] := regexp_split_to_array(btrim(coalesce(p_schedule, '')), '\s+');
  v_hours integer[];
  v_gap integer;
begin
  if cardinality(f) <> 5 or f[3] <> '*' or f[4] <> '*' then
    return null;
  end if;
  if f[5] <> '*' then
    return case when f[5] ~ '^\d$' and f[1] ~ '^\d+$' and f[2] ~ '^\d+$'
      then interval '7 days' end;
  end if;
  if f[2] = '*' then
    return case
      when f[1] = '*' then interval '1 minute'
      when f[1] ~ '^\*/[1-9]\d*$' then make_interval(mins => substr(f[1], 3)::integer)
      when f[1] ~ '^\d+$' then interval '1 hour'
    end;
  end if;
  if f[1] !~ '^\d+$' then
    return null;
  end if;
  if f[2] ~ '^\*/[1-9]\d*$' then
    return make_interval(hours => substr(f[2], 3)::integer);
  end if;
  if f[2] ~ '^\d+(,\d+)*$' then
    select array_agg(h::integer order by h::integer) into v_hours
      from unnest(string_to_array(f[2], ',')) h;
    v_gap := v_hours[1] + 24 - v_hours[cardinality(v_hours)];
    for i in 2..cardinality(v_hours) loop
      v_gap := greatest(v_gap, v_hours[i] - v_hours[i - 1]);
    end loop;
    return make_interval(hours => v_gap);
  end if;
  return null;
end;
$$;
revoke all on function private.cron_longest_gap(text) from public, anon, authenticated, service_role;

-- 2. What the health check remembers about each check. consecutive_failures
-- counts checks for most rows and runs for cron rows.
alter table public.system_health_state
  add column if not exists last_run_at timestamptz,
  add column if not exists alert_count integer not null default 0;
comment on column public.system_health_state.last_run_at is
  'Scheduled jobs only: when the job last started.';
comment on column public.system_health_state.alert_count is
  'Emails sent about the current problem. Above zero with status ok: the "works again" email is still to come.';
comment on column public.system_health_state.failing_since is
  'When the current problem began. Read it only while consecutive_failures is above zero.';

update public.system_health_state s
   set last_run_at = d.started
  from (select 'cron:' || j.jobname as check_id, max(r.start_time) as started
          from cron.job_run_details r
          join cron.job j on j.jobid = r.jobid
         group by j.jobname) d
 where d.check_id = s.check_id and s.last_run_at is null;

-- 3. The outcome of every active job.
--   ok           false when the newest finished run failed or did only part of
--                its work, or when the job did not start in time; null when
--                there is nothing new to judge.
--   counts       whether that is enough to call the job down. A job that runs
--                at least hourly, and a run that did part of its work, must
--                fail twice in a row. Anything else counts at once.
--   failed_runs  0, 1 or 2 (two or more in a row).
create or replace function private.scheduled_job_outcomes()
returns table (
  jobname text,
  last_run_at timestamptz,
  ok boolean,
  counts boolean,
  failed_runs integer,
  detail text
)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_now constant timestamptz := now();
  -- A function may run for 400 seconds and is logged when it ends.
  v_grace constant interval := interval '8 minutes';
  -- Deployed from outside this repository, so they write no function log. Their
  -- own records are read instead.
  v_unlogged constant text[] := array['mhc-edge-sync', 'blog-aggregate'];
  v_from bigint;
begin
  -- runid rises with the start time. Two days hold two runs of a daily job.
  select coalesce((select y.runid from cron.job_run_details y
                   where y.start_time <= v_now - interval '50 hours'
                   order by y.runid desc limit 1), 0)
    into v_from;

  return query
  with sync_jobs as (
    select s.provider_id, s.job_name,
           count(*) over (partition by s.provider_id) as jobs_of_provider
    from public.mhc_price_sync_jobs() s
  ),
  jobs as (
    select j.jobid, j.jobname::text as name,
           private.cron_longest_gap(j.schedule::text) as gap,
           substring(j.command from '/functions/v1/([a-z0-9-]+)') as fn,
           substring(j.command from 'run_logged_cleanup\(\s*''([^'']+)''') as logged_as,
           s.provider_id, s.jobs_of_provider
    from cron.job j
    left join sync_jobs s on s.job_name = j.jobname
    -- The health check cannot judge the run it is part of:
    -- private.alert_failed_cron_runs() watches it.
    where j.active and j.jobname is not null and j.jobname <> 'system-health-check'
  ),
  runs as (
    select d.jobid, d.runid, d.status::text as status, d.start_time as started,
           d.return_message::text as message,
           row_number() over (partition by d.jobid order by d.runid desc) as n
    from cron.job_run_details d
    where d.runid > v_from and d.start_time is not null
  ),
  judged as (
    select r.jobid, r.runid, r.started,
           v.verdict, v.reason
    from runs r
    join jobs j on j.jobid = r.jobid
    -- The function's own log row. A call is matched by when it began, because
    -- one function can serve several jobs two minutes apart. A copy of the
    -- database calling with the wrong secret leaves refused rows next to the
    -- real one, so a success wins.
    left join lateral (
      select l.status, l.http_status, l.error_message
      from public.edge_function_logs l
      where j.fn is not null and r.status = 'succeeded'
        and l.function_name = j.fn and l.triggered_by = 'cron'
        and l.created_at >= r.started and l.created_at < r.started + interval '12 minutes'
        and l.created_at - make_interval(secs => coalesce(l.duration_ms, 0) / 1000.0)
            between r.started - interval '5 seconds' and r.started + interval '100 seconds'
      order by (l.status = 'success') desc, l.created_at
      limit 1
    ) f on true
    left join lateral (
      select s.status, s.tests_seen,
             case when jsonb_typeof(s.errors) = 'array' then jsonb_array_length(s.errors) else 0 end as problems,
             coalesce(s.errors -> 0 ->> 'message', s.errors ->> 0) as first_problem
      from public.scrape_runs s
      where j.provider_id is not null and r.status = 'succeeded'
        and s.provider_id = j.provider_id
        and s.started_at >= r.started - interval '5 seconds'
        and s.started_at < r.started + interval '100 seconds'
      order by array_position(array['success', 'partial'], s.status), s.started_at
      limit 1
    ) s on true
    left join lateral (
      select c.status, c.error_message
      from public.cron_run_log c
      where j.logged_as is not null and r.status = 'succeeded'
        and c.job_name = j.logged_as
        and c.started_at >= r.started - interval '5 seconds'
        and c.started_at < r.started + interval '100 seconds'
      order by c.started_at
      limit 1
    ) c on true
    left join lateral (
      select k.status, k.details ->> 'problem' as problem
      from public.scrape_run_log k
      where j.fn = 'scrape-and-verify' and r.status = 'succeeded'
        and k.trigger_source = 'url-verification'
        and coalesce(k.details ->> 'scope', 'all') = 'all'
        and k.started_at >= r.started - interval '5 seconds'
        -- A full check an admin started since then has done the newest run's work.
        and (r.n = 1 or k.started_at < r.started + interval '100 seconds')
      order by (k.status = 'completed') desc, k.started_at desc
      limit 1
    ) k on true
    cross join lateral (
      select case
        -- The SQL itself.
        when r.status = 'failed'
          then array['failed', coalesce(nullif(btrim(r.message), ''), 'The database gave no reason.')]
        when r.status <> 'succeeded'
          then case when r.started < v_now - interval '30 minutes'
            then array['failed', 'It started and has not finished.'] end
        -- A clean-up that logs itself.
        when j.logged_as is not null
          then case
            when c.status = 'success' then array['ok', null]
            when c.status = 'error' then array['failed', coalesce(c.error_message, 'It gave no reason.')]
            when r.started < v_now - v_grace then array['failed', 'It left no record of finishing.']
          end
        -- A function call that was refused, failed, or never ended.
        when j.fn is not null and j.fn <> all (v_unlogged) and f.status is null
          then case when r.started < v_now - v_grace
            then array['failed', format('The function %s never finished: it was cut off, or the call did not reach it.', j.fn)] end
        when f.status = 'error' and f.http_status in (401, 403) and r.started > v_now - v_grace
          then null -- May be a copy's call. The real one can still be running.
        when f.status = 'error'
          then array['failed', format('The function %s answered: %s', j.fn, coalesce(f.error_message, 'HTTP ' || f.http_status, 'an error'))]
        -- A price sync also records what it could read.
        when j.provider_id is not null
          then case
            when s.status is null
              then case when r.started < v_now - v_grace then array['failed', 'The sync left no record of its run.'] end
            when s.status = 'running'
              then case when r.started < v_now - v_grace then array['failed', 'The sync started and never finished.'] end
            when s.status = 'success' and s.tests_seen = 0 and j.jobs_of_provider = 1
              then array['failed', 'The sync read no listed test.']
            when s.status = 'success' then array['ok', null]
            else array[
              case when s.status = 'partial' then 'part' else 'failed' end,
              format('%s%s',
                case when s.status = 'partial' then 'The sync did part of its work' else 'The sync failed' end,
                case
                  when s.first_problem is null then '.'
                  when s.problems > 1 then format(': %s (and %s more).', rtrim(left(s.first_problem, 250), '. '), s.problems - 1)
                  else format(': %s.', rtrim(left(s.first_problem, 250), '. '))
                end)]
          end
        -- The link check answers at once and works on in the background.
        when j.fn = 'scrape-and-verify'
          then case
            when k.status = 'completed' then array['ok', null]
            when k.status = 'partial' then array['part', coalesce(k.problem, 'Some links could not be checked.')]
            when k.status = 'failed' then array['failed', coalesce(k.problem, 'The link check failed.')]
            when r.started < v_now - v_grace then array['failed', 'The link check never finished.']
          end
        -- A post keeps only the last time it was seen, so only the newest run can
        -- be judged. A provider whose blog gave nothing for three days counts.
        when j.fn = 'blog-aggregate'
          then case
            when r.n > 1 then null
            when exists (select 1 from public.provider_blog_posts b
                          where b.last_seen_at >= r.started - interval '5 seconds')
              then coalesce((
                select array['failed', format('Nothing read from: %s.', string_agg(
                         format('%s (last read %s)', q.provider_id, to_char(q.seen at time zone 'Europe/London', 'DD/MM/YYYY')),
                         ', ' order by q.provider_id))]
                from (select b.provider_id, max(b.last_seen_at) as seen
                        from public.provider_blog_posts b group by b.provider_id
                      having max(b.last_seen_at) < r.started - interval '3 days') q
                having count(*) > 0), array['ok', null])
            when r.started < v_now - v_grace then array['failed', 'It read no provider blog.']
          end
        -- The feed copies are fetched by the database. pg_net keeps an answer
        -- for six hours, so only a recent run can be judged.
        when j.name = 'mhc-shopify-prefetch'
          then case when r.started < v_now - interval '3 minutes' and r.started > v_now - interval '5 hours'
            then (
              select case
                when count(*) filter (where h.status_code = 200) = count(*) and count(*) > 0 then array['ok', null]
                when count(*) filter (where h.status_code = 200) = 0 then array['failed', 'No feed page could be read.']
                else array['part', format('%s of %s feed pages could not be read.',
                  count(*) filter (where h.status_code is distinct from 200), count(*))]
              end
              from public.mhc_feed_requests q
              left join net._http_response h on h.id = q.request_id
              where q.requested_at >= r.started - interval '5 seconds')
          end
        else array['ok', null]
      end as answer
    ) a
    cross join lateral (select a.answer[1] as verdict, a.answer[2] as reason) v
    -- Two judged runs are needed; the newest one or two can still be running.
    where r.n <= 4
  ),
  ranked as (
    select q.*, row_number() over (partition by q.jobid order by q.runid desc) as k
    from judged q
    where q.verdict is not null
  ),
  newest as (
    select r.jobid, r.started, r.verdict, r.reason,
           case when r.verdict = 'ok' then 0
                when p.verdict <> 'ok' then 2
                else 1 end as fails
    from ranked r
    left join ranked p on p.jobid = r.jobid and p.k = 2
    where r.k = 1
  ),
  timed as (
    select j.*, w.started as judged_at, w.verdict, w.reason, w.fails,
           coalesce(st.started, h.last_run_at) as last_started
    from jobs j
    left join newest w on w.jobid = j.jobid
    left join (select u.jobid, max(u.started) as started from runs u group by u.jobid) st
      on st.jobid = j.jobid
    left join public.system_health_state h on h.check_id = 'cron:' || j.name
  )
  select t.name, t.last_started, x.ok, x.counts, x.fails,
         left(regexp_replace(x.detail, '\s+', ' ', 'g'), 1000)
  from timed t
  cross join lateral (
    select false as ok, true as counts, 1 as fails,
           format('It has not started since %s. It should start at least every %s.',
             to_char(t.last_started at time zone 'Europe/London', 'DD/MM/YYYY HH24:MI'),
             case t.gap
               when interval '1 minute' then 'minute'
               when interval '1 hour' then 'hour'
               when interval '24 hours' then 'day'
               when interval '7 days' then 'week'
               else case when t.gap < interval '1 hour'
                 then extract(minute from t.gap)::integer || ' minutes'
                 else extract(hour from t.gap)::integer || ' hours' end
             end) as detail
    where t.last_started + t.gap + greatest(t.gap / 2, interval '15 minutes') < v_now
    union all
    select t.verdict = 'ok',
           t.fails >= 2 or (t.verdict = 'failed' and coalesce(t.gap > interval '1 hour', true)),
           t.fails,
           case when t.verdict <> 'ok' then format('%s run at %s: %s',
             case when t.fails >= 2 then 'The last two runs had problems. The' else 'The' end,
             to_char(t.judged_at at time zone 'Europe/London', 'DD/MM/YYYY HH24:MI'), t.reason) end
    where not coalesce(t.last_started + t.gap + greatest(t.gap / 2, interval '15 minutes') < v_now, false)
  ) x;
end;
$$;
revoke all on function private.scheduled_job_outcomes() from public, anon, authenticated, service_role;

-- 4. A failed clean-up keeps its log row. It used to add a scraper_alerts row of
-- a type that table refuses, which undid the log row as well. The health check
-- now reads cron_run_log, so the extra row is not needed.
create or replace function public.run_logged_cleanup(_job_name text, _sql text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  _log_id uuid;
  _start  timestamptz := clock_timestamp();
  _rows   integer;
begin
  insert into public.cron_run_log(job_name, started_at, status)
  values (_job_name, _start, 'running')
  returning id into _log_id;

  begin
    execute _sql;
    get diagnostics _rows = row_count;

    update public.cron_run_log
       set finished_at   = clock_timestamp(),
           duration_ms   = (extract(epoch from clock_timestamp() - _start) * 1000)::integer,
           status        = 'success',
           rows_affected = _rows
     where id = _log_id;
  exception when others then
    update public.cron_run_log
       set finished_at   = clock_timestamp(),
           duration_ms   = (extract(epoch from clock_timestamp() - _start) * 1000)::integer,
           status        = 'error',
           error_message = sqlerrm
     where id = _log_id;
  end;

  return _log_id;
end;
$function$;

-- The health check emails a failed clean-up within ten minutes, grouped with
-- other failed jobs. The trigger sent a second email for the same failure. Its
-- function stays, so the undo in the header brings it back.
drop trigger if exists trg_cron_run_log_notify_failure on public.cron_run_log;
comment on function public.notify_cron_run_failure() is
  'Not used since 20261229150100: public.system_health_check() emails failed jobs.';

-- 5. Types the code writes and the table refused. detect_protected_call_abuse()
-- runs inside the insert into protected_call_log, so its refused alert also
-- undid the row for the fifth refused call: that burst was never recorded.
-- completeness_audit_failure is written by audit-scrape-completeness.
alter table public.scraper_alerts drop constraint if exists scraper_alerts_alert_type_check;
alter table public.scraper_alerts add constraint scraper_alerts_alert_type_check
  check (alert_type = any (array[
    'below_floor', 'sudden_drop', 'scrape_failed', 'no_data', 'broken_url',
    'denied_call_burst', 'completeness_audit_failure']));
