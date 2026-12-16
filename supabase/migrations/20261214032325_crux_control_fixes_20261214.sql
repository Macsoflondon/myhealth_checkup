-- Restored verbatim from supabase_migrations.schema_migrations (version 20261214032325, name crux_control_fixes_20261214).
-- md5 of the recorded statements: 5ae212f0beef22ca0d6329f08d9536ad
-- Production already records this version as applied, so the migration runner never
-- re-runs it there. It runs only when a database is built from scratch (preview
-- branches, local development). See docs/MIGRATION_RECONCILIATION.md.

-- Crux Control fixes, 14 December 2026.

-- 1. Key for encrypt-sensitive-data, generated inside the database and never displayed.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'encryption_key') then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'base64'),
      'encryption_key',
      'Passphrase for the encrypt-sensitive-data edge function. Generated in the database on 14 Dec 2026 and never displayed.'
    );
  end if;
end $$;

create or replace function public.get_encryption_key()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'encryption_key' limit 1
$$;
revoke all on function public.get_encryption_key() from public, anon, authenticated;
grant execute on function public.get_encryption_key() to service_role;
comment on function public.get_encryption_key() is
  'Returns the encrypt-sensitive-data passphrase from Vault. service_role only.';

-- 2. Users with a verified MFA factor must finish two-step sign-in before they can read or change their own data.
do $$
declare t text;
begin
  foreach t in array array[
    'favorites','saved_comparisons','saved_providers','price_alert_preferences','health_queries',
    'biomarker_readings','user_health_data','uploaded_test_results','test_results','user_preferences',
    'user_consents','recommendation_history','data_sharing_grants','fhir_export_jobs',
    'notification_channel_preferences','notification_events','notification_history','health_insights',
    'health_profiles','orders','user_profiles','data_access_requests','user_health_scores',
    'clinical_biomarker_history','clinical_consent_records','clinical_fhir_bundles',
    'clinical_gp_notifications','clinical_patient_uploads'
  ]
  loop
    execute format('drop policy if exists require_mfa_when_enrolled on public.%I', t);
    execute format(
      'create policy require_mfa_when_enrolled on public.%I as restrictive for all to authenticated '
      || 'using ((select auth.jwt() ->> ''aal'') = ''aal2'' or not (select public.current_user_has_verified_mfa())) '
      || 'with check ((select auth.jwt() ->> ''aal'') = ''aal2'' or not (select public.current_user_has_verified_mfa()))',
      t
    );
  end loop;
end $$;

-- 3. Web vitals summary for admins. web_vitals itself is service-role only, so the
--    function must run as its owner. It already requires the admin role, and
--    has_role() requires a completed two-step sign-in for admins.
alter function public.mcp_web_vitals_summary(integer, integer) security definer;
revoke all on function public.mcp_web_vitals_summary(integer, integer) from public, anon;
grant execute on function public.mcp_web_vitals_summary(integer, integer) to authenticated;

-- 4. Every pg_cron job with its schedule and recent results, for Crux Control.
create or replace function public.admin_cron_overview()
returns table (
  jobname text,
  schedule text,
  active boolean,
  runs_24h bigint,
  failures_24h bigint,
  last_status text,
  last_run_at timestamptz,
  last_duration_ms numeric,
  avg_duration_ms_24h numeric,
  last_error text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.has_role(auth.uid(), 'admin') is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;
  return query
  select
    j.jobname::text,
    j.schedule::text,
    j.active,
    count(d.runid) filter (where d.start_time > now() - interval '24 hours'),
    count(d.runid) filter (where d.start_time > now() - interval '24 hours' and d.status = 'failed'),
    (array_agg(d.status order by d.start_time desc) filter (where d.runid is not null))[1]::text,
    max(d.start_time),
    (array_agg(round((extract(epoch from (d.end_time - d.start_time)) * 1000)::numeric, 0) order by d.start_time desc)
      filter (where d.end_time is not null))[1],
    round(avg(extract(epoch from (d.end_time - d.start_time)) * 1000)
      filter (where d.start_time > now() - interval '24 hours' and d.end_time is not null)::numeric, 0),
    left((array_agg(d.return_message order by d.start_time desc) filter (where d.status = 'failed'))[1], 300)
  from cron.job j
  left join cron.job_run_details d
    on d.jobid = j.jobid and d.start_time > now() - interval '8 days'
  group by j.jobid, j.jobname, j.schedule, j.active
  order by j.jobname;
end;
$$;
revoke all on function public.admin_cron_overview() from public, anon;
grant execute on function public.admin_cron_overview() to authenticated;
comment on function public.admin_cron_overview() is
  'Crux Control: every pg_cron job with schedule, active flag and the last 24 hours of runs. Admin with MFA only.';

-- 5. Keep pg_cron run history to 30 days (173,000 rows had built up since Nov 2025).
select cron.schedule(
  'cleanup-cron-run-details-weekly',
  '45 3 * * 0',
  $job$select public.run_logged_cleanup('cleanup_cron_run_details', 'DELETE FROM cron.job_run_details WHERE end_time < now() - interval ''30 days''')$job$
);

-- 6. Affiliate performance counts qualified clicks, the same rule as the Clicks section:
--    a click with a traffic_flag, or inside a 120-second span holding 10 or more clicks
--    on the same page, is left out. Recorded and automated totals are returned too.
create or replace function public.affiliate_performance(p_from timestamp with time zone, p_to timestamp with time zone, p_provider text default null::text)
returns jsonb
language plpgsql
stable
set search_path to 'public'
as $function$
declare v_result jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  -- Conversion rate only counts conversions matched to a click, so it can never exceed 100 per cent.
  with base as (
    select c.provider_id, c.placement, c.source_page, c.clicked_at, c.traffic_flag,
      count(*) over (
        partition by c.source_page
        order by c.clicked_at
        range between current row and interval '120 seconds' following
      ) as fwd
    from public.affiliate_clicks c
    where c.clicked_at >= p_from - interval '120 seconds' and c.clicked_at < p_to + interval '120 seconds'
  ), swept as (
    select b.*,
      coalesce(bool_or(b.fwd >= 10) over (
        partition by b.source_page
        order by b.clicked_at
        range between interval '120 seconds' preceding and current row
      ), false) as in_sweep
    from base b
  ), clicks as (
    select provider_id, placement,
      count(*) filter (where traffic_flag is null and not in_sweep)::bigint as clicks,
      count(*)::bigint as recorded
    from swept
    where clicked_at >= p_from and clicked_at < p_to and (p_provider is null or provider_id = p_provider)
    group by provider_id, placement
  ), conv as (
    select v.provider_id, coalesce(c.placement, 'unattributed') as placement,
      count(*) filter (where v.status <> 'reversed')::bigint as conversions,
      count(*) filter (where v.status = 'confirmed')::bigint as confirmed,
      count(*) filter (where v.status = 'reversed')::bigint as reversed,
      coalesce(sum(v.commission_gbp) filter (where v.status <> 'reversed'), 0) as commission_gbp,
      coalesce(sum(v.order_value_gbp) filter (where v.status <> 'reversed'), 0) as order_value_gbp
    from public.affiliate_conversions v
    left join public.affiliate_clicks c on c.click_id = v.click_id
    where v.converted_at >= p_from and v.converted_at < p_to and (p_provider is null or v.provider_id = p_provider)
    group by v.provider_id, coalesce(c.placement, 'unattributed')
  ), merged as (
    select coalesce(k.provider_id, v.provider_id) as provider_id, coalesce(k.placement, v.placement) as placement,
      coalesce(k.clicks, 0) as clicks, coalesce(k.recorded, 0) as recorded, coalesce(v.conversions, 0) as conversions,
      case when coalesce(k.placement, v.placement) = 'unattributed' then 0 else coalesce(v.conversions, 0) end as attributed,
      coalesce(v.confirmed, 0) as confirmed,
      coalesce(v.reversed, 0) as reversed, coalesce(v.commission_gbp, 0) as commission_gbp, coalesce(v.order_value_gbp, 0) as order_value_gbp
    from clicks k full join conv v on v.provider_id = k.provider_id and v.placement = k.placement
  )
  select jsonb_build_object(
    'from', p_from, 'to', p_to, 'provider', p_provider,
    'clicks_rule', 'qualified clicks only: automated traffic and 120-second page sweeps are left out',
    'totals', (select jsonb_build_object('clicks', coalesce(sum(clicks),0),
        'recorded_clicks', coalesce(sum(recorded),0),
        'automated_clicks', coalesce(sum(recorded),0) - coalesce(sum(clicks),0),
        'conversions', coalesce(sum(conversions),0),
        'conversion_rate', case when sum(clicks) > 0 then round(sum(attributed)::numeric / sum(clicks), 4) end,
        'commission_gbp', round(coalesce(sum(commission_gbp),0),2), 'order_value_gbp', round(coalesce(sum(order_value_gbp),0),2)) from merged),
    'by_provider', coalesce((select jsonb_agg(jsonb_build_object('provider_id', provider_id, 'clicks', clicks, 'conversions', conversions,
        'conversion_rate', case when clicks > 0 then round(attributed::numeric / clicks, 4) end,
        'commission_gbp', round(commission_gbp,2)) order by clicks desc, provider_id)
      from (select provider_id, sum(clicks) clicks, sum(conversions) conversions, sum(attributed) attributed, sum(commission_gbp) commission_gbp from merged group by provider_id) p), '[]'::jsonb),
    'by_placement', coalesce((select jsonb_agg(jsonb_build_object('placement', placement, 'clicks', clicks, 'conversions', conversions,
        'conversion_rate', case when clicks > 0 then round(attributed::numeric / clicks, 4) end,
        'commission_gbp', round(commission_gbp,2)) order by clicks desc, placement)
      from (select placement, sum(clicks) clicks, sum(conversions) conversions, sum(attributed) attributed, sum(commission_gbp) commission_gbp from merged group by placement) p), '[]'::jsonb),
    'by_provider_placement', coalesce((select jsonb_agg(jsonb_build_object('provider_id', provider_id, 'placement', placement, 'clicks', clicks,
        'conversions', conversions, 'confirmed', confirmed, 'reversed', reversed,
        'conversion_rate', case when clicks > 0 then round(attributed::numeric / clicks, 4) end,
        'commission_gbp', round(commission_gbp,2)) order by provider_id, placement) from merged), '[]'::jsonb)
  ) into v_result;
  return v_result;
end; $function$;

-- 7. Health check floors after the 27 November catalogue clean-up, and monitor EDGE (sports-blood-tests).
update public.scraping_jobs set expected_min_tests = 37, updated_at = now() where provider_id = 'randox';
update public.scraping_jobs set expected_min_tests = 12, updated_at = now() where provider_id = 'london-health-company';
insert into public.scraping_jobs (provider_id, status, expected_min_tests, last_test_count)
select 'sports-blood-tests', 'completed', 10, 12
where not exists (select 1 from public.scraping_jobs where provider_id = 'sports-blood-tests');
