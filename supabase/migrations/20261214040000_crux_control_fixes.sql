-- Crux Control fixes, 14/12/2026. PARITY FILE: the site owner applied every
-- statement below directly to production on 14/12/2026. This file records
-- them so the repository matches the live database. It was written from the
-- live definitions (pg_get_functiondef, pg_policies, pg_indexes, cron.job)
-- and was not executed from here.
--
-- Every statement is safe to run again. No secret value appears in this file.

-- 1. Field-encryption key in Vault, readable by the service role only.
--    A database that has no "encryption_key" secret gets a new random one.
--    An existing secret is never replaced.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'encryption_key') then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'base64'),
      'encryption_key',
      'Field-encryption key read by encrypt-sensitive-data and encryption-status'
    );
  end if;
end
$$;

CREATE OR REPLACE FUNCTION public.get_encryption_key()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select decrypted_secret from vault.decrypted_secrets where name = 'encryption_key' limit 1
$function$;

revoke all on function public.get_encryption_key() from public, anon, authenticated;
grant execute on function public.get_encryption_key() to service_role;

-- 2. One row per pg_cron job for Crux Control. Admins with two-step sign-in only.
CREATE OR REPLACE FUNCTION public.admin_cron_overview()
 RETURNS TABLE(jobname text, schedule text, active boolean, runs_24h bigint, failures_24h bigint, last_status text, last_run_at timestamp with time zone, last_duration_ms numeric, avg_duration_ms_24h numeric, last_error text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

revoke all on function public.admin_cron_overview() from public, anon;
grant execute on function public.admin_cron_overview() to authenticated, service_role;

-- 3. The web vitals summary runs as its owner so admins can read vitals through
--    it. Its own admin check is unchanged.
alter function public.mcp_web_vitals_summary(integer, integer) security definer;

-- 4. Affiliate performance: qualified clicks in totals.clicks, plus
--    recorded_clicks, automated_clicks and the clicks_rule text.
CREATE OR REPLACE FUNCTION public.affiliate_performance(p_from timestamp with time zone, p_to timestamp with time zone, p_provider text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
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

revoke all on function public.affiliate_performance(timestamp with time zone, timestamp with time zone, text) from public, anon;
grant execute on function public.affiliate_performance(timestamp with time zone, timestamp with time zone, text) to authenticated, service_role;

-- 5. A user with a verified MFA factor must be at aal2 on their own data.
--    Restrictive, so it narrows the existing policies and grants nothing.
drop policy if exists require_mfa_when_enrolled on public.biomarker_readings;
create policy require_mfa_when_enrolled on public.biomarker_readings
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.clinical_biomarker_history;
create policy require_mfa_when_enrolled on public.clinical_biomarker_history
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.clinical_consent_records;
create policy require_mfa_when_enrolled on public.clinical_consent_records
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.clinical_fhir_bundles;
create policy require_mfa_when_enrolled on public.clinical_fhir_bundles
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.clinical_gp_notifications;
create policy require_mfa_when_enrolled on public.clinical_gp_notifications
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.clinical_patient_uploads;
create policy require_mfa_when_enrolled on public.clinical_patient_uploads
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.data_access_requests;
create policy require_mfa_when_enrolled on public.data_access_requests
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.data_sharing_grants;
create policy require_mfa_when_enrolled on public.data_sharing_grants
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.favorites;
create policy require_mfa_when_enrolled on public.favorites
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.fhir_export_jobs;
create policy require_mfa_when_enrolled on public.fhir_export_jobs
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.health_insights;
create policy require_mfa_when_enrolled on public.health_insights
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.health_profiles;
create policy require_mfa_when_enrolled on public.health_profiles
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.health_queries;
create policy require_mfa_when_enrolled on public.health_queries
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.notification_channel_preferences;
create policy require_mfa_when_enrolled on public.notification_channel_preferences
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.notification_events;
create policy require_mfa_when_enrolled on public.notification_events
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.notification_history;
create policy require_mfa_when_enrolled on public.notification_history
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.orders;
create policy require_mfa_when_enrolled on public.orders
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.price_alert_preferences;
create policy require_mfa_when_enrolled on public.price_alert_preferences
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.recommendation_history;
create policy require_mfa_when_enrolled on public.recommendation_history
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.saved_comparisons;
create policy require_mfa_when_enrolled on public.saved_comparisons
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.saved_providers;
create policy require_mfa_when_enrolled on public.saved_providers
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.test_results;
create policy require_mfa_when_enrolled on public.test_results
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.uploaded_test_results;
create policy require_mfa_when_enrolled on public.uploaded_test_results
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.user_consents;
create policy require_mfa_when_enrolled on public.user_consents
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.user_health_data;
create policy require_mfa_when_enrolled on public.user_health_data
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.user_health_scores;
create policy require_mfa_when_enrolled on public.user_health_scores
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.user_preferences;
create policy require_mfa_when_enrolled on public.user_preferences
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));
drop policy if exists require_mfa_when_enrolled on public.user_profiles;
create policy require_mfa_when_enrolled on public.user_profiles
  as restrictive for all to authenticated
  using (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())))
  with check (((select (auth.jwt() ->> 'aal'::text)) = 'aal2'::text) or (not (select public.current_user_has_verified_mfa())));

-- 6. Indexes for the invocation log.
create index if not exists edge_function_logs_created_at_idx
  on public.edge_function_logs using btree (created_at desc);
create index if not exists edge_function_logs_fn_created_idx
  on public.edge_function_logs using btree (function_name, created_at desc);

-- 7. Weekly 30-day retention for pg_cron run history and the invocation log.
select cron.unschedule(jobname) from cron.job
  where jobname in ('cleanup-cron-run-details-weekly', 'cleanup-edge-function-logs-weekly');
select cron.schedule(
  'cleanup-cron-run-details-weekly',
  '45 3 * * 0',
  $cron$select public.run_logged_cleanup('cleanup_cron_run_details', 'DELETE FROM cron.job_run_details WHERE end_time < now() - interval ''30 days''')$cron$
);
select cron.schedule(
  'cleanup-edge-function-logs-weekly',
  '55 3 * * 0',
  $cron$select public.run_logged_cleanup('cleanup_edge_function_logs', 'DELETE FROM public.edge_function_logs WHERE created_at < now() - interval ''30 days''')$cron$
);

-- 8. Scraper health floors.
update public.scraping_jobs set expected_min_tests = 37, updated_at = now()
  where provider_id = 'randox' and expected_min_tests is distinct from 37;
update public.scraping_jobs set expected_min_tests = 12, updated_at = now()
  where provider_id = 'london-health-company' and expected_min_tests is distinct from 12;
insert into public.scraping_jobs (provider_id, status, expected_min_tests, last_test_count)
  values ('sports-blood-tests', 'completed', 10, 12)
  on conflict (provider_id) do nothing;

-- Rollback (run by hand only if this must be undone):
--   drop policy require_mfa_when_enrolled on public.<table>;  -- each of the 28 tables in section 5
--   select cron.unschedule('cleanup-cron-run-details-weekly');
--   select cron.unschedule('cleanup-edge-function-logs-weekly');
--   drop index if exists public.edge_function_logs_created_at_idx, public.edge_function_logs_fn_created_idx;
--   alter function public.mcp_web_vitals_summary(integer, integer) security invoker;
--   drop function if exists public.admin_cron_overview();
--   drop function if exists public.get_encryption_key();
--   delete from public.scraping_jobs where provider_id = 'sports-blood-tests';
--   affiliate_performance: restore the previous definition from the migration before this one.
