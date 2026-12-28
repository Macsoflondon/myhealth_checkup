-- APPROVED 28/12/2026 with the owner's corrections, and committed as
-- supabase/migrations/20261228103300_price_sync_one_feed_page_list.sql.
-- Kept as the reviewed text. Do not run it from here.
-- Evidence and apply order: docs/price-sync-feed-list-review-2026-12-28.md
-- Test: scripts/sql-tests/run-feed-list.sh
--
-- admin_request_price_sync() counted stored feed pages and expected nine. There have been
-- eight since Lola left Shopify, so every manual Shopify sync fetched all feeds again and
-- waited two minutes. The page list now lives in one function, which the fetch loops over
-- and the manual sync checks page by page. It also fetches again when a page's last fetch
-- left nothing the syncs can read, and never starts a sync within two minutes of a fetch.
-- Lola is no longer marked as reading a Shopify feed. The 100-minute rule stays.
-- create or replace keeps the owner and grants of the three existing functions.

-- The only place to add or remove a Shopify feed page.
create or replace function public.mhc_shopify_feed_urls()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'https://www.clinilabs.co.uk/products.json?limit=250&page=1',
    'https://www.medichecks.com/products.json?limit=250&page=1',
    'https://www.medichecks.com/products.json?limit=250&page=2',
    'https://www.medichecks.com/products.json?limit=250&page=3',
    'https://goodbodyclinic.com/products.json?limit=250&page=1',
    'https://goodbodyclinic.com/products.json?limit=250&page=2',
    'https://londonhealthcompany.co.uk/products.json?limit=250&page=1',
    'https://londonhealthcompany.co.uk/products.json?limit=250&page=2'
  ]
$$;

revoke all on function public.mhc_shopify_feed_urls() from public, anon, authenticated;
grant execute on function public.mhc_shopify_feed_urls() to service_role;

-- Lola's sync reads its own site, not a Shopify feed. Only that line differs from 20261127213546.
create or replace function public.mhc_price_sync_jobs()
returns table (provider_id text, job_name text, reads_shopify_feed boolean)
language sql
immutable
set search_path = public
as $$
  values
    ('medichecks', 'mhc-medichecks-p1', true),
    ('medichecks', 'mhc-medichecks-p2', true),
    ('medichecks', 'mhc-medichecks-p3', true),
    ('clinilabs', 'mhc-clinilabs', true),
    ('lola-health', 'mhc-lola', false),
    ('goodbody-clinic', 'mhc-goodbody', true),
    ('london-health-company', 'mhc-london-health', true),
    ('randox', 'mhc-randox', false),
    ('medical-diagnosis', 'mhc-medical-diagnosis-b1', false),
    ('medical-diagnosis', 'mhc-medical-diagnosis-b2', false),
    ('medical-diagnosis', 'mhc-medical-diagnosis-b3', false),
    ('medical-diagnosis', 'mhc-medical-diagnosis-b4', false),
    ('medical-diagnosis', 'mhc-medical-diagnosis-b5', false),
    ('london-medical-laboratory', 'mhc-lml', false),
    ('sports-blood-tests', 'mhc-edge', false)
$$;

CREATE OR REPLACE FUNCTION public.mhc_prefetch_shopify_feeds()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_url text;
  v_id bigint;
  v_count integer := 0;
begin
  -- Live only: raises when Vault has no mhc_sync_secret, as on a preview copy.
  perform public.mhc_sync_secret();

  foreach v_url in array public.mhc_shopify_feed_urls()
  loop
    v_id := net.http_get(
      url := v_url,
      headers := jsonb_build_object(
        'User-Agent', 'myhealthcheckup-comparison-bot/1.0 (+https://myhealthcheckup.co.uk)',
        'Accept', 'application/json'
      ),
      timeout_milliseconds := 60000
    );
    insert into public.mhc_feed_requests (feed_url, request_id, requested_at)
    values (v_url, v_id, now())
    on conflict (feed_url) do update
      set request_id = excluded.request_id, requested_at = excluded.requested_at;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$function$;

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
begin
  if public.has_role(v_uid, 'admin') is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;

  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;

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
      from public.scrape_runs s where s.provider_id = v_provider;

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
    return jsonb_build_object('queued', v_queued, 'skipped', v_skipped, 'feeds_refreshing', false);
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

  return jsonb_build_object('queued', v_queued, 'skipped', v_skipped, 'feeds_refreshing', v_feed_refresh);
end;
$function$;

-- Rollback: run mhc_prefetch_shopify_feeds() from 20261228101344, admin_request_price_sync()
-- from 20261228064245 and mhc_price_sync_jobs() from 20261127213546, then:
-- drop function public.mhc_shopify_feed_urls();
