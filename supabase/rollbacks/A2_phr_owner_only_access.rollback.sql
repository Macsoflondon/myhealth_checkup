-- Rollback for migration A2. Not a migration: run by hand only if A2 must be undone.
-- Restores the policies and privileges recorded on 29 November 2026 before A2.
-- Restoring them also restores the admin access and TRUNCATE exposure A2 removed.

drop function if exists public.record_admin_stats();

drop policy if exists "health_profiles owner read" on public.health_profiles;
create policy "health_profiles owner all" on public.health_profiles for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant insert, update, delete on table public.health_profiles to authenticated;

create policy "source_documents owner insert" on public.source_documents for insert to authenticated
  with check (private.owns_health_profile(health_profile_id));
grant insert on table public.source_documents to authenticated;

drop policy if exists "clinical_consent_records owner read" on public.clinical_consent_records;
create policy "user_consent_records" on public.clinical_consent_records for all
  using (((select auth.uid()) = user_id) or has_role((select auth.uid()), 'admin'::app_role));

drop policy if exists "clinical_patient_uploads owner read" on public.clinical_patient_uploads;
create policy "user_clinical_uploads" on public.clinical_patient_uploads for all
  using (((select auth.uid()) = user_id) or has_role((select auth.uid()), 'admin'::app_role));

drop policy if exists "clinical_biomarker_history owner read" on public.clinical_biomarker_history;
create policy "user_biomarker_history" on public.clinical_biomarker_history for all
  using (((select auth.uid()) = user_id) or has_role((select auth.uid()), 'admin'::app_role));

drop policy if exists "clinical_fhir_bundles owner read" on public.clinical_fhir_bundles;
create policy "user_fhir_bundles" on public.clinical_fhir_bundles for all
  using (((select auth.uid()) = user_id) or has_role((select auth.uid()), 'admin'::app_role));

drop policy if exists "clinical_gp_notifications owner read" on public.clinical_gp_notifications;
create policy "user_gp_notifications" on public.clinical_gp_notifications for all
  using (((select auth.uid()) = user_id) or has_role((select auth.uid()), 'admin'::app_role));

drop policy if exists "fhir_jobs_own_read" on public.fhir_export_jobs;
create policy "fhir_jobs_own_read" on public.fhir_export_jobs for select to authenticated
  using (((select auth.uid()) = user_id) or has_role((select auth.uid()), 'admin'::app_role));

create policy "Insert results (admin or own)" on public.test_results for insert to authenticated
  with check (has_role((select auth.uid()), 'admin'::app_role) or (user_id = (select auth.uid())));
create policy "Professionals can update test results" on public.test_results for update to authenticated
  using (has_role((select auth.uid()), 'admin'::app_role) or has_role((select auth.uid()), 'moderator'::app_role))
  with check (has_role((select auth.uid()), 'admin'::app_role) or has_role((select auth.uid()), 'moderator'::app_role));

drop policy if exists "health_insights owner read" on public.health_insights;
create policy "Users view own insights, admins and moderators view all" on public.health_insights for select to authenticated
  using (((select auth.uid()) = user_id) or has_role((select auth.uid()), 'admin'::app_role) or has_role((select auth.uid()), 'moderator'::app_role));
create policy "Only admins can insert health insights" on public.health_insights for insert
  with check (has_role((select auth.uid()), 'admin'::app_role) or has_role((select auth.uid()), 'moderator'::app_role));

grant all on table public.clinical_consent_records, public.clinical_patient_uploads,
  public.clinical_biomarker_history, public.clinical_fhir_bundles, public.clinical_gp_notifications,
  public.fhir_export_jobs, public.test_results, public.health_insights, public.health_queries,
  public.user_health_data, public.biomarker_readings, public.uploaded_test_results,
  public.user_consents to authenticated;
grant select, references, trigger on table public.clinical_consent_records, public.clinical_patient_uploads,
  public.clinical_biomarker_history, public.clinical_fhir_bundles, public.clinical_gp_notifications,
  public.fhir_export_jobs to anon;
