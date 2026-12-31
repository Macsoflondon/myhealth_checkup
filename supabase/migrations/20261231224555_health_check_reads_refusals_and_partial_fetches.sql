-- The health check sees what each scheduled job did, in three more cases.
--
-- What was wrong (platform audit of 30/12/2026, cc-operations-9 and the requests
-- of the sync-legacy-blogs and cc-operations packages):
--  - A feed fetch (mhc-shopify-prefetch) that lost some pages, run after run, never
--    counted. Two runs in a row must fail, and only one could ever be judged:
--    pg_net keeps an answer for six hours and the job runs every six hours.
--  - A job whose every call was refused read "never finished: it was cut off, or
--    the call did not reach it". The log holds the refusal and nothing read it.
--  - blog-aggregate and mhc-edge-sync now keep a call log. They were left out of
--    that part because they kept none.
--  - A sentence for the owner held a status code ("answered: HTTP 502: ...").
--    It now says what happened, in the words of private.answer_in_words()
--    (20261231224531), and gives the function's own reason.
--  - A run of an old price function could stand in for a live sync's record.
--
-- What it adds:
--  1. private.scheduled_job_outcomes(), replaced: the five points above. A run of
--     blog-aggregate or mhc-edge-sync from before its first log row is judged as
--     before, so the last run before the deploy is not called unfinished.
--  2. private.yearly_partition_gap(timestamptz): which yearly partition is missing.
--  3. provider_blog_posts.article_read_at: when the daily job last read the article
--     itself. last_seen_at only says that the provider still lists it, so articles
--     whose pages cannot be read looked fresh.
-- system_health_check() (next migration) reads all three.
--
-- Live data: no row changes. The new column is empty until blog-aggregate runs.
-- On 31/12/2026 the two functions had no row in edge_function_logs, and the live
-- definition replaced here was the one of 20261229150100.
--
-- Undo: put back system_health_check() first (see the next migration), then
-- scheduled_job_outcomes() from 20261229150100, redeploy the earlier
-- blog-aggregate, and:
--   drop function private.yearly_partition_gap(timestamptz);
--   alter table public.provider_blog_posts drop column article_read_at;
-- Tests: scripts/sql-tests/run-system-health.sh

-- 1. The outcome of every active job.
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
  -- These two keep a call log only since this release. A run from before their
  -- first log row is judged by their own records, as it was then.
  v_newly_logged constant text[] := array['mhc-edge-sync', 'blog-aggregate'];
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
    -- A function that refused every call of the job. The log files a refused call
    -- under "public", because anyone can say they are the job.
    left join lateral (
      select l.http_status
      from public.edge_function_logs l
      where f.status is null and j.fn is not null and r.status = 'succeeded'
        and l.function_name = j.fn and l.triggered_by = 'public' and l.http_status in (401, 403)
        and l.created_at >= r.started and l.created_at < r.started + interval '12 minutes'
        and l.created_at - make_interval(secs => coalesce(l.duration_ms, 0) / 1000.0)
            between r.started - interval '5 seconds' and r.started + interval '100 seconds'
      order by l.created_at
      limit 1
    ) d on true
    left join lateral (
      select s.status, s.tests_seen,
             case when jsonb_typeof(s.errors) = 'array' then jsonb_array_length(s.errors) else 0 end as problems,
             coalesce(s.errors -> 0 ->> 'message', s.errors ->> 0) as first_problem
      from public.scrape_runs s
      where j.provider_id is not null and r.status = 'succeeded'
        and s.provider_id = j.provider_id
        -- The live syncs only: never an old price function or the picture sync.
        and s.scraper_function like 'mhc-%' and s.scraper_function <> 'mhc-image-sync'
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
    -- The reason without the status code that rows from before this release
    -- start with. A row that holds nothing else gave no reason.
    cross join lateral (
      select nullif(btrim(regexp_replace(f.error_message, '^HTTP \d{3}(: |$)', '')), '') as reason
    ) w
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
        when j.fn is not null and f.status is null and (j.fn <> all (v_newly_logged)
            or exists (select 1 from public.edge_function_logs l
                        where l.function_name = j.fn and l.created_at < r.started))
          then case when r.started < v_now - v_grace
            then array['failed', case when d.http_status is not null
              then format('The function %s %s.', j.fn, private.answer_in_words(d.http_status))
              else format('The function %s never finished: it was cut off, or the call did not reach it.', j.fn) end] end
        when f.status = 'error' and f.http_status in (401, 403) and r.started > v_now - v_grace
          then null -- May be a copy's call. The real one can still be running.
        when f.status = 'error'
          -- system_health_check() reads the words of a freeze and of the hourly
          -- AI OS sync here, to send one email for one cause.
          then array['failed', case
            when f.http_status = 423 then format('The function %s %s.', j.fn, private.answer_in_words(423))
            -- The log's own words for an answer without a reason.
            when w.reason like 'It % and gave no reason.' then format('The function %s %s', j.fn, substr(w.reason, 4))
            when w.reason is not null then format('The function %s did not do its work: %s', j.fn, w.reason)
            when f.http_status >= 400 then format('The function %s %s and gave no reason.', j.fn, private.answer_in_words(f.http_status))
            else format('The function %s stopped with an error and gave no reason.', j.fn) end]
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
        -- It answers 202 when it starts, so its log says it began, not that it
        -- finished: the posts say that. A post keeps only the last time it was
        -- seen, so only the newest run can be judged. A provider that gives
        -- nothing is the check provider_blogs.
        when j.fn = 'blog-aggregate'
          then case
            when r.n > 1 then null
            when exists (select 1 from public.provider_blog_posts b
                          where b.last_seen_at >= r.started - interval '5 seconds')
              then array['ok', null]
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
                else 1 end as fails,
           -- The run before it can no longer be judged.
           p.jobid is null as alone
    from ranked r
    left join ranked p on p.jobid = r.jobid and p.k = 2
    where r.k = 1
  ),
  timed as (
    select j.*, w.started as judged_at, w.verdict, w.reason,
           -- Then the stored state says how that one went: a failure that began
           -- before this run started is an earlier run's, and no good run has
           -- ended it. The feed fetch needs this: its answers last six hours,
           -- so two of its runs are never there together.
           case when w.fails = 1 and w.alone and h.consecutive_failures > 0
                     and h.failing_since < w.started
                then 2 else w.fails end as fails,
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

-- 2. The yearly partitions ensure-yearly-partitions-monthly should have made.
-- Null when no such table is split by year, '' when nothing is missing, else what
-- to tell the owner. The year now is always needed, the next one from 1 October.
create or replace function private.yearly_partition_gap(p_now timestamptz default now())
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_year constant integer := extract(year from p_now at time zone 'utc');
  v_month constant integer := extract(month from p_now at time zone 'utc');
  v_tables text[];
  v_missing text;
  v_need integer;
begin
  select array_agg(t.name order by t.name) into v_tables
  from unnest(array['ai_operation_logs', 'funnel_events', 'platform_metrics', 'user_events']) t(name)
  where exists (select 1 from pg_catalog.pg_partitioned_table p
                where p.partrelid = to_regclass(format('public.%I', t.name)));
  if v_tables is null then
    return null;
  end if;
  for v_need in v_year .. v_year + (v_month >= 10)::integer loop
    select string_agg(t.name, ', ' order by t.name) into v_missing
    from unnest(v_tables) t(name)
    where to_regclass(format('public.%I', t.name || '_' || v_need)) is null;
    if v_missing is not null then
      return format('No partition for %s in %s. Writes to them fail %s. The job ensure-yearly-partitions-monthly makes them: see why it did not.',
        v_need, v_missing, case when v_need = v_year then 'now' else 'from 01/01/' || v_need end);
    end if;
  end loop;
  return '';
end;
$$;
revoke all on function private.yearly_partition_gap(timestamptz) from public, anon, authenticated, service_role;
comment on function private.yearly_partition_gap(timestamptz) is
  'What to tell the owner when a yearly partition is missing, empty when none is. Read by public.system_health_check().';

-- 3. When an article itself was last read.
alter table public.provider_blog_posts add column if not exists article_read_at timestamptz;
comment on column public.provider_blog_posts.article_read_at is
  'When blog-aggregate last read the article itself, from its page or the feed. last_seen_at also moves when the provider only lists it. Null: not since 31/12/2026.';
