-- My Health Record, migration A7: audit trail with IDs only.
--
-- WHY
--   The governance pack requires every upload, edit, verification, release and
--   deletion to be logged with actor and time, and logs to hold record IDs,
--   never values. The record tables had no audit triggers. The legacy health
--   tables test_results, biomarker_readings and uploaded_test_results used
--   public.log_data_access(), which copies the whole new row, values included,
--   into audit_logs.new_data. Those three triggers move to the IDs-only
--   function here. public.log_data_access() itself is unchanged, because other
--   tables may still use it.
--
-- ROLLBACK
--   Drop the record_audit triggers below, recreate the three
--   audit_*_changes triggers with public.log_data_access(), and drop
--   private.log_health_record_change().

create or replace function private.log_health_record_change()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  insert into public.audit_logs (user_id, action, table_name, record_id, purpose, data_classification)
  values (
    (select auth.uid()),
    tg_op,
    tg_table_name,
    case when tg_op = 'DELETE' then old.id else new.id end,
    'my_health_record',
    'health'
  );
  return null;
end;
$$;
revoke all on function private.log_health_record_change() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'health_profiles','source_documents','diagnostic_reports','observations',
    'observation_reference_ranges','clinical_consent_records'
  ] loop
    execute format('drop trigger if exists record_audit on public.%I', t);
    execute format(
      'create trigger record_audit after insert or update or delete on public.%I
         for each row execute function private.log_health_record_change()', t);
  end loop;
end $$;

drop trigger if exists audit_test_results_changes on public.test_results;
create trigger audit_test_results_changes after insert or update or delete on public.test_results
  for each row execute function private.log_health_record_change();

drop trigger if exists audit_biomarker_readings_changes on public.biomarker_readings;
create trigger audit_biomarker_readings_changes after insert or update or delete on public.biomarker_readings
  for each row execute function private.log_health_record_change();

drop trigger if exists audit_uploaded_test_results_changes on public.uploaded_test_results;
create trigger audit_uploaded_test_results_changes after insert or update or delete on public.uploaded_test_results
  for each row execute function private.log_health_record_change();
