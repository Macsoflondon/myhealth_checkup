-- My Health Record, migration A2: owner-only access to health tables.
--
-- WHY
--   A live check on 29 November 2026 found three problems on the health tables.
--   1. Admin and moderator branches in policies on clinical_consent_records,
--      clinical_patient_uploads, clinical_biomarker_history,
--      clinical_fhir_bundles, clinical_gp_notifications, fhir_export_jobs,
--      test_results and health_insights. The governance pack allows no staff
--      read path to health record content.
--   2. authenticated held TRUNCATE on 15 of these tables. Row level security
--      does not apply to TRUNCATE, so any signed-in account could have emptied
--      them. anon held SELECT, REFERENCES or TRIGGER on several.
--   3. Signed-in users could write record tables directly. Record writes now go
--      only through the SECURITY DEFINER record RPCs (A3, A5), which check
--      consent, two-factor and the gate.
--   Every table was empty when this ran, and the Stage 1 gate blocked writes,
--   so no live feature loses access.
--
--   Admins keep one view: public.record_admin_stats(), counts only.
--
-- ROLLBACK
--   See supabase/rollbacks/A2_phr_owner_only_access.rollback.sql.

-- 1. Privileges: nothing for anon, no TRUNCATE/REFERENCES/TRIGGER for anyone
--    but the owner and service_role.
do $$
declare
  t text;
begin
  foreach t in array array[
    'health_profiles','source_documents','diagnostic_reports','observations',
    'observation_reference_ranges','clinical_consent_records','clinical_patient_uploads',
    'clinical_review_comments','clinical_biomarker_history','clinical_fhir_bundles',
    'clinical_gp_notifications','fhir_export_jobs','test_results','health_insights',
    'user_health_scores','user_health_data','health_queries','biomarker_readings',
    'uploaded_test_results','user_consents'
  ] loop
    execute format('revoke all on table public.%I from public, anon', t);
    execute format('revoke truncate, references, trigger on table public.%I from authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;
end $$;

-- 2. Record tables: signed-in users read their own rows; writes go through RPCs.
revoke insert, update, delete on table public.health_profiles from authenticated;
revoke insert, update, delete on table public.source_documents from authenticated;
revoke insert, update, delete on table public.diagnostic_reports from authenticated;
revoke insert, update, delete on table public.observations from authenticated;
revoke insert, update, delete on table public.observation_reference_ranges from authenticated;
revoke insert, update, delete on table public.clinical_consent_records from authenticated;
revoke insert, update, delete on table public.clinical_patient_uploads from authenticated;
grant select on table public.health_profiles, public.source_documents, public.diagnostic_reports,
  public.observations, public.observation_reference_ranges, public.clinical_consent_records,
  public.clinical_patient_uploads to authenticated;

drop policy if exists "health_profiles owner all" on public.health_profiles;
create policy "health_profiles owner read" on public.health_profiles
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "source_documents owner insert" on public.source_documents;

drop policy if exists "user_consent_records" on public.clinical_consent_records;
create policy "clinical_consent_records owner read" on public.clinical_consent_records
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "user_clinical_uploads" on public.clinical_patient_uploads;
create policy "clinical_patient_uploads owner read" on public.clinical_patient_uploads
  for select to authenticated
  using (user_id = (select auth.uid()));

-- 3. Unused clinical tables: owner read only until Layer 5 has its own review.
revoke insert, update, delete on table public.clinical_biomarker_history,
  public.clinical_fhir_bundles, public.clinical_gp_notifications from authenticated;
grant select on table public.clinical_biomarker_history, public.clinical_fhir_bundles,
  public.clinical_gp_notifications to authenticated;

drop policy if exists "user_biomarker_history" on public.clinical_biomarker_history;
create policy "clinical_biomarker_history owner read" on public.clinical_biomarker_history
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "user_fhir_bundles" on public.clinical_fhir_bundles;
create policy "clinical_fhir_bundles owner read" on public.clinical_fhir_bundles
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "user_gp_notifications" on public.clinical_gp_notifications;
create policy "clinical_gp_notifications owner read" on public.clinical_gp_notifications
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "fhir_jobs_own_read" on public.fhir_export_jobs;
create policy "fhir_jobs_own_read" on public.fhir_export_jobs
  for select to authenticated
  using (user_id = (select auth.uid()));

-- 4. Legacy tables: remove staff branches. A8 retires these tables.
drop policy if exists "Insert results (admin or own)" on public.test_results;
drop policy if exists "Professionals can update test results" on public.test_results;
revoke insert, update, delete on table public.test_results from authenticated;

drop policy if exists "Users view own insights, admins and moderators view all" on public.health_insights;
drop policy if exists "Only admins can insert health insights" on public.health_insights;
create policy "health_insights owner read" on public.health_insights
  for select to authenticated
  using (user_id = (select auth.uid()));

-- 5. Counts-only view for admins with two-factor (private.has_role checks aal2).
create or replace function public.record_admin_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  if not public.has_role((select auth.uid()), 'admin'::public.app_role) then
    raise exception using errcode = '42501', message = 'Admin with two-factor required.';
  end if;
  return jsonb_build_object(
    'profiles', (select count(*) from public.health_profiles),
    'documents', (select count(*) from public.source_documents),
    'reports_draft', (select count(*) from public.diagnostic_reports where status = 'draft'),
    'reports_released', (select count(*) from public.diagnostic_reports where status = 'released'),
    'observations', (select count(*) from public.observations),
    'live_storage_consents', (select count(*) from public.clinical_consent_records
      where consent_type = 'health_record_storage' and granted and revoked_at is null),
    'live_extraction_consents', (select count(*) from public.clinical_consent_records
      where consent_type = 'automated_extraction' and granted and revoked_at is null),
    'generated_at', now()
  );
end;
$$;

revoke all on function public.record_admin_stats() from public, anon;
grant execute on function public.record_admin_stats() to authenticated, service_role;
