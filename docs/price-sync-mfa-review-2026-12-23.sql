-- SUPERSEDED 23/12/2026 by supabase/migrations/20261223120000_price_sync_request_requires_two_step_sign_in.sql (same function body, without begin/commit). Kept for the review record.
-- REVIEW DRAFT, NOT APPLIED. Not a migration: do not copy into supabase/migrations without the owner's say.
-- Written 23/12/2026 for the security finding "Any admin can start a price sync without two-step sign-in".
--
-- What it changes: public.admin_request_price_sync(text) now also requires the caller's session to have
-- completed two-step sign-in (aal2), the same check admin_price_sync_status() already makes. The admin
-- check also now refuses a NULL result. Nothing else in the body, the signature, the owner or the grants
-- changes; CREATE OR REPLACE keeps the existing ACL (authenticated and service_role may execute, anon may not).
--
-- Note: service_role callers carry no aal claim, so they are refused too. Nothing calls it that way today:
-- the only caller is the Price sync panel (src/api/supabase/priceSync.api.ts) with the admin's own session.
--
-- Check after applying (as an admin signed in without the second step, expect 42501 'Two-step sign-in required';
-- with the second step, expect the usual queued/skipped JSON):
--   select public.admin_request_price_sync('randox');
--
-- Rollback: re-run the function from supabase/migrations/20261018130000_mhc_manual_price_sync.sql.

begin;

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
  v_oldest_feed timestamptz;
  v_feed_pages integer;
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
    select min(f.requested_at), count(*) into v_oldest_feed, v_feed_pages
      from public.mhc_feed_requests f;
    if v_feed_pages < 9 or v_oldest_feed < v_now - interval '100 minutes' then
      perform public.mhc_prefetch_shopify_feeds();
      v_feed_refresh := true;
      v_feed_base := v_now + interval '2 minutes';
    end if;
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

commit;
