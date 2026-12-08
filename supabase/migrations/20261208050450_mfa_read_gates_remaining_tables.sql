-- Applied by Claude on 08/12/2026 as version 20261208050450. Drafted by Lovable
-- on 06/12/2026. Runs after 20261206073000 (it uses
-- public.current_user_has_verified_mfa()).
--
-- clinical_loinc_mappings and clinical_snomed_mappings are NOT in the list
-- below. Both sit behind biomarker_ddl_guard, which blocked the policy change,
-- and the lock was not bypassed. Both are admin-only, and private.has_role
-- already returns false for the admin role unless the JWT is aal2, so their
-- reads are already gated.
--
-- The scanner named four tables, but the same gap exists wherever the app shows
-- data only after the two-step check while the table's read policy does not
-- ask for it. Live pg_policies was read on 06/12/2026 to build these lists.
-- Additive only: restrictive SELECT policies, nothing existing is altered.
-- Does not touch personal_health_records_enabled() or any stage 2 gate.

-- 1. Tables whose only readers are admins (every permissive SELECT/ALL policy
--    is has_role(auth.uid(),'admin')). Admin reads always need aal2.
--    Nobody else can read these today, so nobody else is affected.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'affiliate_clicks','affiliate_conversions','ai_operation_logs','ai_prompt_versions',
    'ai_vector_index_log','apify_provider_configs','audit_retention_policy',
    'benchmark_cohort_policies','biomarker_audit_runs',
    'clinical_reference_ranges','cron_run_log','csp_reports',
    'edge_function_logs','encryption_keys','engine_audit_log','engine_checkpoints',
    'engine_freezes','engine_runs','funnel_events','ingestion_adapters','ingestion_events',
    'landing_signups','newsletter_subscribers','operational_alerts','os_plugin_settings',
    'os_plugin_snapshots','os_plugin_sync_log','platform_metrics',
    'popular_test_enrichment_cache','product_change_log','product_popularity',
    'product_scores','protected_call_log','provider_catalogue_snapshots',
    'provider_image_audit','provider_metadata','provider_metrics','provider_test_exclusions',
    'provider_test_history','revenue_events','role_audit_log','scrape_change_events',
    'scrape_operations','scrape_run_log','scrape_runs','scraper_alerts','scraping_jobs',
    'security_alert_recipients','security_scan_snapshots','seo_crawl_issues',
    'seo_keyword_rankings','seo_page_metrics','siem_export_cursor','soc_incident_events',
    'soc_incidents','sync_heartbeat','user_events','user_sessions','web_vitals'
  ] LOOP
    -- Skip a policy an earlier, narrower migration already created
    -- (20261208050416 for scraper_alerts).
    CONTINUE WHEN EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = t
        AND policyname = t || '_read_requires_mfa');
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated '
      'USING ((SELECT auth.jwt() ->> ''aal'') = ''aal2'')',
      t || '_read_requires_mfa', t);
  END LOOP;
END $$;

-- 2. Member health-record tables. A member who has set up two-step sign-in
--    must have completed it this session; members without it are unchanged.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'clinical_biomarker_history','clinical_fhir_bundles','clinical_gp_notifications',
    'clinical_patient_uploads','clinical_review_comments','diagnostic_reports',
    'fhir_export_jobs','health_insights','health_profiles','health_queries',
    'observation_reference_ranges','observations','result_release_events',
    'source_documents','specimens','test_results','user_health_data','user_health_scores'
  ] LOOP
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated '
      'USING ((SELECT auth.jwt() ->> ''aal'') = ''aal2'' '
      'OR NOT (SELECT public.current_user_has_verified_mfa()))',
      t || '_read_requires_completed_mfa', t);
  END LOOP;
END $$;

-- 3. Result files. Signed links for the private test-results bucket are issued
--    through this read policy, so it gets the same member rule.
CREATE POLICY test_results_files_read_requires_completed_mfa
ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated
USING (
  bucket_id <> 'test-results'
  OR (SELECT auth.jwt() ->> 'aal') = 'aal2'
  OR NOT (SELECT public.current_user_has_verified_mfa())
);

-- LEFT FOR CLAUDE'S DECISION (not changed here, each needs its own rule):
--  a. Tables read by admins AND by members for their own rows:
--     user_roles, user_profiles, orders, notification_history,
--     data_sharing_grants, organisations, organisation_members.
--     user_roles and user_profiles are read at aal1 to decide whether to show
--     the step-up prompt, so a blanket gate would break sign-in for admins.
--  b. Tables with public rows plus admin-only drafts: curated_test_profiles,
--     curated_test_profile_biomarkers, reference_range_contexts,
--     image_audit_results, biomarker_category_map.
--  c. Member tables that are not health results: user_consents,
--     data_access_requests, clinical_consent_records, favorites, saved_*,
--     user_preferences, price_alert_preferences, recommendation_history,
--     notification_*, mfa_backup_codes.
--  d. SECURITY DEFINER functions bypass these policies. The record_* functions
--     from the My Health Record migrations and the os_*/mcp_*/admin_* functions
--     were not reviewed here for an aal2 check of their own.
--
-- Acceptance: as in 20261206073000, per table. Also confirm an admin at aal1
-- can still reach the step-up prompt and the public site still loads signed in.
--
-- Rollback: drop each policy named <table>_read_requires_mfa,
-- <table>_read_requires_completed_mfa and
-- test_results_files_read_requires_completed_mfa.
