-- My Health Record, migration A8: stop writes to the legacy health tables.
--
-- WHY
--   The record uses health_profiles, source_documents, diagnostic_reports,
--   observations and clinical_consent_records. Seven older tables duplicate
--   that model or hold platform-made interpretation:
--   user_consents, uploaded_test_results, biomarker_readings, test_results,
--   clinical_biomarker_history (trend_direction, ai_interpretation),
--   user_health_scores and health_insights.
--   All seven were empty when this ran (the owner's two test uploads were
--   deleted the same day at his request).
--
--   This migration removes every write path for signed-in users. It keeps
--   SELECT for now, because live components (StageOneHealthRecords,
--   ClientPortal, HealthScoreCard) still query some of these tables, and a
--   revoked SELECT would turn their empty states into errors. Build brief
--   prompt C7 removes that code, and migration A9 then drops the tables.
--
-- ROLLBACK
--   grant insert, update, delete on table <each table below> to authenticated;
--   (A2 had already removed admin write branches and TRUNCATE.)

do $$
declare
  t text;
begin
  foreach t in array array[
    'user_consents','uploaded_test_results','biomarker_readings','test_results',
    'clinical_biomarker_history','user_health_scores','health_insights'
  ] loop
    execute format('revoke insert, update, delete on table public.%I from authenticated', t);
    execute format('comment on table public.%I is %L', t,
      'Retired by My Health Record migration A8 (29 Nov 2026). Read-only until build brief C7 removes its code; A9 drops it.');
  end loop;
end $$;
