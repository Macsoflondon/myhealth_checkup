-- The manual price sync queue and the "last sync" figures.
--
-- WHAT WAS WRONG
--   CAT-6  "Last sync" added up every run in the 40 minutes before the newest,
--          so a sync repeated by hand counted twice (London Medical Laboratory
--          read 73 checked on 29/12/2026, for 37 listed tests).
--   CAT-8  Whether a manual request failed was read from net._http_response,
--          which pg_net empties after six hours. All 51 rows of
--          mhc_manual_runs had lost their answer on 30/12/2026.
--   CAT-9  Two requests in the same moment both queued a provider. A request
--          that could not be sent rolled back the whole call, stayed queued and
--          blocked every other row for good. An old row never expired.
--   CAT-10 Runs of the old price functions counted as price syncs.
--   CAT-20 Finding nine dates read all 7,156 index entries of scrape_runs.
--   CAT-22 "Updated" meant rows written, whether or not anything changed.
--
-- WHAT IT DOES
--   Adds three columns to mhc_manual_runs and replaces three functions.
--   private.record_price_sync_request() writes who asked for a sync, and what
--   was queued or left out, to the change log in the same transaction.
--   private.answer_in_words() names an answer without its status code. The
--   health check (20270102120555) uses the same words.
--   mhc_process_manual_runs() copies each answer onto its row within a minute.
--   admin_price_sync_status() also gives last_cycle.prices_changed.
--
-- LIVE DATA
--   Nothing is changed when this runs. The 51 rows already sent keep an unknown
--   answer, which reads as no known failure. No row was waiting on 30/12/2026.
--
-- ROLLBACK
--   Run admin_price_sync_status() from 20261230110000,
--   admin_request_price_sync() from 20261228103300 and
--   mhc_process_manual_runs() from 20261018130000 again, then:
--   alter table public.mhc_manual_runs drop column if exists status_code,
--     drop column if exists timed_out, drop column if exists answered_at;
--   drop function if exists private.record_price_sync_request(text, jsonb);
--   drop function if exists private.answer_in_words(integer);

alter table public.mhc_manual_runs
  add column if not exists status_code integer,
  add column if not exists timed_out boolean,
  add column if not exists answered_at timestamptz;

comment on column public.mhc_manual_runs.status_code is
  'HTTP status the sync answered with. Null with answered_at set: no answer came.';

create or replace function public.mhc_process_manual_runs()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_command text;
  v_request bigint;
  v_sent integer := 0;
begin
  -- Keep each answer: pg_net deletes its own copy after six hours.
  update public.mhc_manual_runs m
    set status_code = a.status_code, timed_out = coalesce(a.timed_out, false), answered_at = now()
    from net._http_response a
    where a.id = m.request_id and m.answered_at is null
      and m.sent_at > now() - interval '6 hours';

  -- A request this late would arrive on top of a scheduled sync.
  update public.mhc_manual_runs m
    set sent_at = now(), error = 'It waited more than 30 minutes, so it was not sent.'
    where m.id in (
      select w.id from public.mhc_manual_runs w
      where w.sent_at is null and w.run_after < now() - interval '30 minutes'
      for update skip locked);

  for r in
    select m.id, m.job_name
    from public.mhc_manual_runs m
    where m.sent_at is null and m.run_after <= now()
    order by m.run_after, m.id
    for update skip locked
  loop
    select j.command into v_command from cron.job j where j.jobname = r.job_name;
    if v_command is null or not public.mhc_is_price_sync_command(v_command) then
      update public.mhc_manual_runs
        set sent_at = now(), error = 'The scheduled job is missing or is not a price sync request.'
        where id = r.id;
      continue;
    end if;
    -- One request that cannot be sent never holds back the others.
    begin
      execute v_command into v_request;
      update public.mhc_manual_runs set sent_at = now(), request_id = v_request where id = r.id;
      v_sent := v_sent + 1;
    exception when others then
      raise warning 'mhc_process_manual_runs: % was not sent (%)', r.job_name, sqlstate;
      update public.mhc_manual_runs
        set sent_at = now(), error = 'The database could not send the request.'
        where id = r.id;
    end;
  end loop;
  return v_sent;
end;
$$;

revoke all on function public.mhc_process_manual_runs() from public, anon, authenticated;
grant execute on function public.mhc_process_manual_runs() to service_role;

create schema if not exists private;
-- What an answer means, for a sentence an admin reads: "The sync " and these
-- words. No status code: it says nothing to the reader.
create or replace function private.answer_in_words(p_status integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_status in (401, 403) then 'refused the request'
    when p_status in (404, 410) then 'was not found'
    when p_status in (408, 504, 522, 524, 546) then 'took too long'
    when p_status = 423 then 'was stopped by the freeze on price syncs'
    when p_status = 429 then 'had too many requests'
    when p_status >= 500 then 'had a fault'
    when p_status >= 400 then 'did not accept the request'
    when p_status >= 300 then 'sent the request to another address'
    else 'gave an answer we did not expect'
  end;
$$;
revoke all on function private.answer_in_words(integer) from public, anon, authenticated, service_role;

-- The problem of a sync run an admin needs to know first. A run whose prices
-- look wrongly scaled writes none (pricesInDoubt in _shared/scrape), and says so
-- after the pages it could not read, so the first problem would hide it.
create or replace function private.sync_problem(p_errors jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(e.value ->> 'message', e.value #>> '{}')
  from jsonb_array_elements(case when jsonb_typeof(p_errors) = 'array' then p_errors else '[]' end)
    with ordinality e(value, place)
  order by (e.value::text like '%no price was written%') desc, e.place
  limit 1;
$$;
revoke all on function private.sync_problem(jsonb) from public, anon, authenticated, service_role;

-- The change log row of a request, in the request's own transaction: it is
-- there when the request was taken and gone when it failed.
create or replace function private.record_price_sync_request(p_provider text, p_result jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.admin_activity_log
    (admin_user_id, action, resource_type, resource_id, resource_name, new_value, success, error_message)
  select auth.uid(), 'price_sync_requested', 'price_sync', p_provider,
    case when p_provider is null then 'Every provider'
      else coalesce((select m.provider_name from public.provider_metadata m where m.slug = p_provider limit 1), p_provider) end,
    p_result, q.jobs > 0,
    case when q.jobs = 0 then 'Nothing was queued.'
      || case when p_provider is null then '' else coalesce(' ' || (p_result -> 'skipped' -> 0 ->> 'reason'), '') end end
  from (select jsonb_array_length(p_result -> 'queued') as jobs) q;
$$;
revoke all on function private.record_price_sync_request(text, jsonb) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_request_price_sync(p_provider text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_providers text[];
  v_eligible text[] := '{}';
  v_skipped jsonb := '[]'::jsonb;
  v_queued jsonb := '[]'::jsonb;
  v_feed_refresh boolean := false;
  v_feed_base timestamptz := now();
  v_min_minute integer;
  v_provider text;
  v_pending integer;
  v_last_request timestamptz;
  v_last_run timestamptz;
  v_result jsonb;
begin
  if public.has_role(v_uid, 'admin') is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;

  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;

  -- One request at a time. Without this, two requests in the same moment both
  -- saw an empty queue and both queued the provider. The next one waits here,
  -- then reads what the first one queued.
  perform pg_advisory_xact_lock(hashtext('mhc_manual_runs'));

  if p_provider is null then
    select array_agg(distinct j.provider_id order by j.provider_id) into v_providers
    from public.mhc_price_sync_jobs() j;
  elsif exists (select 1 from public.mhc_price_sync_jobs() j where j.provider_id = p_provider) then
    v_providers := array[p_provider];
  else
    raise exception 'Unknown provider: %', p_provider using errcode = '22023';
  end if;

  foreach v_provider in array v_providers loop
    select count(*) filter (where m.sent_at is null), max(m.requested_at)
      into v_pending, v_last_request
      from public.mhc_manual_runs m where m.provider_id = v_provider;
    select max(s.started_at) into v_last_run
      from public.scrape_runs s where s.provider_id = v_provider
        and s.scraper_function like 'mhc-%' and s.scraper_function <> 'mhc-image-sync';

    if v_pending > 0 then
      v_skipped := v_skipped || jsonb_build_object('provider_id', v_provider,
        'reason', 'A manual sync is already queued.');
    elsif v_last_request > v_now - interval '15 minutes' then
      v_skipped := v_skipped || jsonb_build_object('provider_id', v_provider,
        'reason', format('A manual sync was requested at %s. Try again after %s.',
          to_char(v_last_request at time zone 'Europe/London', 'HH24:MI'),
          to_char((v_last_request + interval '15 minutes') at time zone 'Europe/London', 'HH24:MI')));
    elsif v_last_run > v_now - interval '15 minutes' then
      v_skipped := v_skipped || jsonb_build_object('provider_id', v_provider,
        'reason', format('Prices were synced at %s. Try again after %s.',
          to_char(v_last_run at time zone 'Europe/London', 'HH24:MI'),
          to_char((v_last_run + interval '15 minutes') at time zone 'Europe/London', 'HH24:MI')));
    else
      v_eligible := v_eligible || v_provider;
    end if;
  end loop;

  if cardinality(v_eligible) = 0 then
    v_result := jsonb_build_object('queued', v_queued, 'skipped', v_skipped, 'feeds_refreshing', false);
    perform private.record_price_sync_request(p_provider, v_result);
    return v_result;
  end if;

  if exists (
    select 1 from public.mhc_price_sync_jobs() j
    where j.provider_id = any (v_eligible) and j.reads_shopify_feed
  ) then
    -- Fetch again when a listed page was never requested, is over 100 minutes old, or had
    -- its two minutes and left no copy the syncs can read.
    if exists (
      select 1 from unnest(public.mhc_shopify_feed_urls()) as u(url)
      left join public.mhc_feed_requests f on f.feed_url = u.url
      where f.requested_at is null
         or f.requested_at < v_now - interval '100 minutes'
         or (f.requested_at < v_now - interval '2 minutes' and not exists (
               -- Same test as mhc_feed_page(). The case opens a reply only when its id
               -- matches. Without it Postgres reads every stored reply, about a second a page.
               select 1 from net._http_response r
               where case when r.id = f.request_id and r.status_code = 200
                          then left(ltrim(r.content), 1) = '{' end))
    ) then
      perform public.mhc_prefetch_shopify_feeds();
      v_feed_refresh := true;
    end if;
    -- Start two minutes after the newest fetch, whoever asked for it.
    select greatest(v_now, max(f.requested_at) + interval '2 minutes') into v_feed_base
      from public.mhc_feed_requests f
      where f.feed_url = any (public.mhc_shopify_feed_urls());
  end if;

  select min(split_part(c.schedule, ' ', 1)::integer) into v_min_minute
    from public.mhc_price_sync_jobs() j
    join cron.job c on c.jobname = j.job_name
    where j.provider_id = any (v_eligible);

  with ins as (
    insert into public.mhc_manual_runs (provider_id, job_name, requested_by, run_after)
    select j.provider_id, j.job_name, v_uid,
      (case when j.reads_shopify_feed then v_feed_base else v_now end)
        + make_interval(mins => split_part(c.schedule, ' ', 1)::integer - v_min_minute)
    from public.mhc_price_sync_jobs() j
    join cron.job c on c.jobname = j.job_name
    where j.provider_id = any (v_eligible)
    returning provider_id, run_after
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'provider_id', q.provider_id, 'jobs', q.jobs,
      'first_run_at', q.first_run_at, 'last_run_at', q.last_run_at)
      order by q.first_run_at, q.provider_id), '[]'::jsonb)
    into v_queued
    from (
      select provider_id, count(*) as jobs, min(run_after) as first_run_at, max(run_after) as last_run_at
      from ins group by provider_id
    ) q;

  -- Providers whose scheduled jobs no longer exist get nothing queued.
  select v_skipped || coalesce(jsonb_agg(jsonb_build_object('provider_id', e.p,
      'reason', 'Its scheduled sync job was not found.')), '[]'::jsonb)
    into v_skipped
    from unnest(v_eligible) as e(p)
    where not exists (select 1 from jsonb_array_elements(v_queued) x where x ->> 'provider_id' = e.p);

  perform public.mhc_process_manual_runs();

  v_result := jsonb_build_object('queued', v_queued, 'skipped', v_skipped, 'feeds_refreshing', v_feed_refresh);
  perform private.record_price_sync_request(p_provider, v_result);
  return v_result;
end;
$function$;

revoke all on function public.admin_request_price_sync(text) from public, anon;
grant execute on function public.admin_request_price_sync(text) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_price_sync_status()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_result jsonb;
begin
  if public.has_role(auth.uid(), 'admin') is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;

  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;

  with providers as (
    select j.provider_id, min(split_part(c.schedule, ' ', 1)::integer) as first_minute
    from public.mhc_price_sync_jobs() j
    left join cron.job c on c.jobname = j.job_name
    group by j.provider_id
  ),
  latest as (
    -- One step into idx_scrape_runs_provider_started for each provider.
    select p.provider_id, n.newest
    from providers p
    cross join lateral (
      select s.started_at as newest
      from public.scrape_runs s
      where s.provider_id = p.provider_id
        and s.scraper_function like 'mhc-%' and s.scraper_function <> 'mhc-image-sync'
      order by s.started_at desc
      limit 1
    ) n
  ),
  -- The newest run of each part. A sync repeated within the 40 minutes replaces
  -- the one before it and is never added to it.
  parts as (
    select distinct on (s.provider_id, s.scraper_function, k.part)
      s.provider_id, s.status, s.started_at, s.finished_at, s.tests_seen,
      s.tests_updated, s.tests_new, s.tests_deactivated, s.errors
    from latest l
    -- The limit keeps this a short walk of the same index for each provider. A
    -- plain join reads the whole table. No cycle has come near 100 runs.
    cross join lateral (
      select r.*
      from public.scrape_runs r
      where r.provider_id = l.provider_id
        and r.started_at >= l.newest - interval '40 minutes'
        and r.scraper_function like 'mhc-%' and r.scraper_function <> 'mhc-image-sync'
      order by r.started_at desc
      limit 100
    ) s
    cross join lateral (
      select coalesce(s.metadata ->> 'page', s.metadata ->> 'batch_index', s.metadata ->> 'offset', '') as part
    ) k
    order by s.provider_id, s.scraper_function, k.part, s.started_at desc
  ),
  cycle as (
    select s.provider_id,
      min(s.started_at) as started_at,
      max(s.finished_at) as finished_at,
      case
        when bool_or(s.status in ('error', 'failed')) then 'error'
        -- A run writes its row as running before it starts work. The longest
        -- run on record took under three minutes, so one still running after
        -- ten was cut off and will never finish.
        when bool_or(s.status = 'running' and s.started_at < now() - interval '10 minutes') then 'error'
        when bool_or(s.status = 'running') then 'running'
        when bool_or(s.status = 'partial') then 'partial'
        when bool_and(s.status = 'success') then 'success'
        else 'error'
      end as status,
      sum(s.tests_seen) as tests_seen,
      sum(s.tests_updated) as tests_updated,
      sum(s.tests_new) as tests_new,
      sum(s.tests_deactivated) as tests_deactivated,
      sum(case when jsonb_typeof(s.errors) = 'array' then jsonb_array_length(s.errors) else 0 end) as errors,
      private.sync_problem(jsonb_path_query_array(
        jsonb_agg(case when jsonb_typeof(s.errors) = 'array' then s.errors else '[]' end order by s.started_at),
        'strict $[*][*]')) as problem,
      count(*) as runs
    from parts s
    group by s.provider_id
  ),
  -- Counted from the record each price change leaves, so it means the same for
  -- every provider. tests_updated counts rows written, changed or not.
  repriced as (
    select c.provider_id, count(p.id) as prices_changed
    from cycle c
    left join public.provider_price_changes p on p.provider_id = c.provider_id
      and p.changed_at >= c.started_at
      and p.changed_at <= coalesce(c.finished_at, now())
    group by c.provider_id
  ),
  manual as (
    select m.provider_id,
      count(*) filter (where m.sent_at is null) as queued_jobs,
      min(m.run_after) filter (where m.sent_at is null) as next_job_at,
      max(m.requested_at) as last_requested_at
    from public.mhc_manual_runs m
    group by m.provider_id
  ),
  last_batch as (
    select m.provider_id,
      count(*) filter (where f.failure is not null) as failed_jobs,
      max(f.failure) as failure
    from public.mhc_manual_runs m
    join manual x on x.provider_id = m.provider_id and m.requested_at = x.last_requested_at
    cross join lateral (
      select case
        when m.error is not null then m.error
        when m.status_code not between 200 and 299 then 'The sync ' || private.answer_in_words(m.status_code) || '.'
        -- No answer is a failure only when no sync began. A long sync can work
        -- on after the request that started it was given up.
        when m.answered_at is not null and m.status_code is null and not exists (
          select 1 from public.scrape_runs s
          where s.provider_id = m.provider_id and s.started_at >= m.sent_at
            and s.scraper_function like 'mhc-%' and s.scraper_function <> 'mhc-image-sync'
        ) then case when m.timed_out then 'The request timed out.' else 'The sync could not be reached.' end
      end as failure
    ) f
    group by m.provider_id
  ),
  active as (
    select t.provider_id, count(*) as active_tests
    from public.provider_tests t
    where t.is_active
    group by t.provider_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'provider_id', p.provider_id,
      'active_tests', coalesce(a.active_tests, 0),
      'last_cycle', case when c.provider_id is null then null else jsonb_build_object(
        'status', c.status, 'started_at', c.started_at, 'finished_at', c.finished_at,
        'tests_seen', c.tests_seen, 'tests_updated', c.tests_updated, 'tests_new', c.tests_new,
        'tests_deactivated', c.tests_deactivated, 'errors', c.errors, 'runs', c.runs,
        'prices_changed', r.prices_changed, 'problem', left(c.problem, 300)) end,
      'next_scheduled_at', case when p.first_minute is null then null else (
        select min(t) from (values
          (date_trunc('hour', now(), 'UTC') - make_interval(hours => extract(hour from now() at time zone 'UTC')::integer % 6)
            + make_interval(mins => p.first_minute)),
          (date_trunc('hour', now(), 'UTC') - make_interval(hours => extract(hour from now() at time zone 'UTC')::integer % 6)
            + make_interval(hours => 6, mins => p.first_minute))
        ) v(t) where t > now()) end,
      'queued_jobs', coalesce(m.queued_jobs, 0),
      'next_job_at', m.next_job_at,
      'last_requested_at', m.last_requested_at,
      'last_request_failed_jobs', coalesce(b.failed_jobs, 0),
      'last_request_failure', b.failure
    ) order by p.provider_id), '[]'::jsonb)
    into v_result
    from providers p
    left join cycle c on c.provider_id = p.provider_id
    left join repriced r on r.provider_id = p.provider_id
    left join manual m on m.provider_id = p.provider_id
    left join last_batch b on b.provider_id = p.provider_id
    left join active a on a.provider_id = p.provider_id;

  return v_result;
end;
$function$;

revoke all on function public.admin_price_sync_status() from public, anon;
grant execute on function public.admin_price_sync_status() to authenticated, service_role;
