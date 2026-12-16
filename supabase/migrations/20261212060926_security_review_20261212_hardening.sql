create or replace function public.admin_price_sync_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if public.has_role(auth.uid(), 'admin') is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;

  -- Factor enrolment is not proof that this session completed verification.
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
    select s.provider_id, max(s.started_at) as newest
    from public.scrape_runs s
    join providers p on p.provider_id = s.provider_id
    group by s.provider_id
  ),
  cycle as (
    select s.provider_id,
      min(s.started_at) as started_at,
      max(s.finished_at) as finished_at,
      case
        when bool_or(s.status in ('error', 'failed')) then 'error'
        when bool_or(s.status = 'partial') then 'partial'
        when bool_and(s.status = 'success') then 'success'
        else max(s.status)
      end as status,
      sum(s.tests_seen) as tests_seen,
      sum(s.tests_updated) as tests_updated,
      sum(s.tests_new) as tests_new,
      sum(s.tests_deactivated) as tests_deactivated,
      sum(case when jsonb_typeof(s.errors) = 'array' then jsonb_array_length(s.errors) else 0 end) as errors,
      count(*) as runs
    from public.scrape_runs s
    join latest l on l.provider_id = s.provider_id
    where s.started_at >= l.newest - interval '40 minutes'
    group by s.provider_id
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
      count(*) filter (where m.error is not null
        or r.timed_out
        or (r.status_code is not null and r.status_code not between 200 and 299)) as failed_jobs,
      max(coalesce(m.error,
        case when r.timed_out then 'The request timed out.'
             when r.status_code not between 200 and 299 then format('The sync answered %s.', r.status_code)
        end)) as failure
    from public.mhc_manual_runs m
    join manual x on x.provider_id = m.provider_id and m.requested_at = x.last_requested_at
    left join net._http_response r on r.id = m.request_id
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
        'tests_deactivated', c.tests_deactivated, 'errors', c.errors, 'runs', c.runs) end,
      'next_scheduled_at', case when p.first_minute is null then null else (
        select min(t) from (values
          (date_trunc('hour', now()) - make_interval(hours => extract(hour from now() at time zone 'UTC')::integer % 6)
            + make_interval(mins => p.first_minute)),
          (date_trunc('hour', now()) - make_interval(hours => extract(hour from now() at time zone 'UTC')::integer % 6)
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
    left join manual m on m.provider_id = p.provider_id
    left join last_batch b on b.provider_id = p.provider_id
    left join active a on a.provider_id = p.provider_id;

  return v_result;
end;
$$;

-- Replay adaptation (2026-12-16): production ran this step as a single REVOKE on the 19
-- relations listed below. storage_cleanup_log_20261128 and
-- provider_test_image_backup_20261025 were created in production outside any migration
-- and dropped on 14 Dec 2026 (20261214040624), so a database built from this repository
-- never has them and the single REVOKE stopped every build here. The same REVOKE now
-- names only the relations that exist. Production's result is identical.
do $replay$
declare
  v_targets text;
begin
  select string_agg(t, ', ' order by o)
    into v_targets
  from unnest(array[
    'public.admin_recovery_tokens', 'public.mfa_backup_codes', 'public.encryption_keys',
    'public.user_sessions', 'public.admin_activity_log', 'public.siem_export_cursor',
    'public.soc_incidents', 'public.soc_incident_events', 'public.edge_function_logs',
    'public.engine_audit_log', 'public.data_sharing_grants', 'public.revenue_events',
    'public.apify_provider_configs', 'public.audit_retention_policy',
    'public.storage_cleanup_log_20261128', 'public.provider_test_image_backup_20261025',
    'public.provider_tests_needing_rescrape', 'public.unresolved_biomarker_labels',
    'public.biomarker_data_quality'
  ]) with ordinality as x(t, o)
  where to_regclass(t) is not null;

  if v_targets is not null then
    execute 'revoke select on table ' || v_targets || ' from anon';
  end if;
end $replay$;
