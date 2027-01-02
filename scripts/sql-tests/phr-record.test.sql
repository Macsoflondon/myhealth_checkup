-- Scenario test for My Health Record migrations A1 to A8 (29 Nov 2026),
-- A3b, A5b and A6b (4 Dec 2026).
-- Runs as one DO block and always ends by raising an exception, so every
-- change rolls back. The exception message is the result: it starts with
-- PHR_TEST_PASS or PHR_TEST_FAIL and lists each check.
-- A refusal counts only with the hint or message of its own rule: any other
-- error (a missing function, a broken query) is a failure, not a refusal.
-- Needs the two made-up accounts below in auth.users. The scripts that run it add them.
do $$
declare
  a uuid := '5ec0d000-0000-4000-8000-00000000000a';
  b uuid := '5ec0d000-0000-4000-8000-00000000000b';
  hash text := repeat('a', 64);
  out text := '';
  fails integer := 0;
  v jsonb;
  rep uuid;
  obs uuid[];
  n integer;
  h text;
  rep2 uuid;
begin
  -- Setup as owner: A and B on the test list.
  insert into private.phr_test_users (user_id, note) values (a, 'test A'), (b, 'test B');

  -- 1. Gate closed for an account not on the list (simulated by an unlisted session).
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated', 'aal', 'aal2')::text, true);
  if public.personal_health_records_enabled() then
    fails := fails + 1; out := out || ' FAIL gate_unlisted;';
  else out := out || ' ok gate_unlisted;'; end if;

  -- Act as A with two-factor.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';

  -- 2. Upload refused without consent.
  begin
    perform public.record_begin_upload('application/pdf', 1000, hash, true);
    fails := fails + 1; out := out || ' FAIL upload_without_consent;';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    if h = 'consent_required:health_record_storage' then out := out || ' ok upload_without_consent;';
    else fails := fails + 1; out := out || ' FAIL upload_without_consent:' || sqlerrm || ';'; end if;
  end;

  -- 3. Extraction consent refused before storage consent.
  begin
    perform public.record_grant_consent('automated_extraction', '1.0', hash);
    fails := fails + 1; out := out || ' FAIL extraction_before_storage;';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    if h = 'consent_required:health_record_storage' then out := out || ' ok extraction_before_storage;';
    else fails := fails + 1; out := out || ' FAIL extraction_before_storage:' || sqlerrm || ';'; end if;
  end;

  -- 3b. FHIR export consent refused before storage consent.
  begin
    perform public.record_grant_consent('fhir_data_export', '1.0', hash);
    fails := fails + 1; out := out || ' FAIL fhir_before_storage;';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    if h = 'consent_required:health_record_storage' then out := out || ' ok fhir_before_storage;';
    else fails := fails + 1; out := out || ' FAIL fhir_before_storage:' || sqlerrm || ';'; end if;
  end;

  -- 4. Grant storage consent with only a caller-supplied forwarding header:
  --    no address hash is stored.
  perform set_config('request.headers', '{"x-forwarded-for":"6.6.6.6"}', true);
  perform public.record_grant_consent('health_record_storage', '1.0', hash);
  select count(*) into n from public.clinical_consent_records
   where user_id = a and consent_type = 'health_record_storage' and ip_hash is null;
  if n = 1 then out := out || ' ok spoofed_ip_ignored;'; else fails := fails + 1; out := out || ' FAIL spoofed_ip_ignored;'; end if;

  -- 4b. FHIR export consent with the Cloudflare address: hash stored.
  perform set_config('request.headers', '{"cf-connecting-ip":"203.0.113.7","x-forwarded-for":"6.6.6.6"}', true);
  perform public.record_grant_consent('fhir_data_export', '1.0', hash);
  select count(*) into n from public.clinical_consent_records
   where user_id = a and consent_type = 'fhir_data_export' and revoked_at is null
     and ip_hash = encode(sha256(convert_to('203.0.113.7', 'UTF8')), 'hex');
  if n = 1 then out := out || ' ok fhir_consent_trusted_ip;'; else fails := fails + 1; out := out || ' FAIL fhir_consent_trusted_ip;'; end if;
  perform set_config('request.headers', '', true);

  -- 4c. Upload, add manual results.
  v := public.record_begin_upload('application/pdf', 1000, hash, true);
  if v ->> 'storage_path' like a::text || '/%.pdf' then out := out || ' ok upload_path;';
  else fails := fails + 1; out := out || ' FAIL upload_path;'; end if;

  v := public.record_add_manual(null, '{"laboratory":"Test Lab","collected_at":"2026-11-01T09:00:00Z"}',
    '[{"label":"Ferritin","value":"85","value_numeric":85,"unit":"ug/L","range_low":30,"range_high":400,"flag":""},
      {"label":"Vitamin D","value":"40","value_numeric":40,"unit":"nmol/L","range_low":50,"range_high":175,"flag":"L"}]');
  rep := (v ->> 'report_id')::uuid;

  -- 5. Drafts hidden from normal reads, visible through record_get_drafts().
  select count(*) into n from public.observations;
  if n = 0 then out := out || ' ok drafts_hidden;'; else fails := fails + 1; out := out || ' FAIL drafts_hidden;'; end if;
  v := public.record_get_drafts();
  if jsonb_array_length(v -> 0 -> 'items') = 2 then out := out || ' ok get_drafts;';
  else fails := fails + 1; out := out || ' FAIL get_drafts;'; end if;

  -- 6. Release refused while one value is unverified, though the other is confirmed.
  --    The refusal undoes the confirmation too.
  begin
    perform public.record_verify(array[(v -> 0 -> 'items' -> 0 ->> 'id')::uuid]);
    perform public.record_release_report(rep);
    fails := fails + 1; out := out || ' FAIL release_unverified;';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    if h = 'unverified_remaining' then out := out || ' ok release_unverified;';
    else fails := fails + 1; out := out || ' FAIL release_unverified:' || sqlerrm || ';'; end if;
  end;

  -- 7. Correct one value, confirm the other, release.
  select array_agg((x ->> 'id')::uuid order by x ->> 'label') into obs
  from jsonb_array_elements(v -> 0 -> 'items') x;
  perform public.record_edit_observation(obs[2], '42', 42, 'nmol/L', 50, 175, null, 'L');
  perform public.record_verify(array[obs[1]]);
  perform public.record_release_report(rep);
  select count(*) into n from public.observations;
  if n = 2 then out := out || ' ok released_visible;'; else fails := fails + 1; out := out || ' FAIL released_visible:' || n || ';'; end if;

  -- 8. Direct writes refused.
  begin
    update public.observations set source_flag = 'X';
    fails := fails + 1; out := out || ' FAIL direct_write;';
  exception when others then
    get stacked diagnostics h = message_text;
    if h = 'permission denied for table observations' then out := out || ' ok direct_write;';
    else fails := fails + 1; out := out || ' FAIL direct_write:' || sqlerrm || ';'; end if;
  end;

  -- 9. B sees nothing of A's and cannot act on it.
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.observations;
  if n = 0 then out := out || ' ok cross_read;'; else fails := fails + 1; out := out || ' FAIL cross_read;'; end if;
  select count(*) into n from public.source_documents;
  if n = 0 then out := out || ' ok cross_read_documents;'; else fails := fails + 1; out := out || ' FAIL cross_read_documents;'; end if;
  begin
    perform public.record_delete_report(rep);
    fails := fails + 1; out := out || ' FAIL cross_delete;';
  exception when others then
    get stacked diagnostics h = message_text;
    if h = 'Report not found.' then out := out || ' ok cross_delete;';
    else fails := fails + 1; out := out || ' FAIL cross_delete:' || sqlerrm || ';'; end if;
  end;

  -- 10. A without two-factor is refused.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  begin
    perform public.record_get_drafts();
    fails := fails + 1; out := out || ' FAIL aal1;';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    if h = 'aal2_required' then out := out || ' ok aal1;';
    else fails := fails + 1; out := out || ' FAIL aal1:' || sqlerrm || ';'; end if;
  end;

  -- 10b. Signed in without two-factor, on an account that has it: the rows stay hidden.
  execute 'reset role';
  insert into auth.mfa_factors (id, user_id, status) values (gen_random_uuid(), a, 'verified');
  execute 'set local role authenticated';
  select (select count(*) from public.observations) + (select count(*) from public.source_documents)
    + (select count(*) from public.health_profiles) into n;
  if n = 0 then out := out || ' ok aal1_rows_hidden;'; else fails := fails + 1; out := out || ' FAIL aal1_rows_hidden:' || n || ';'; end if;

  -- 11. Admin stats refused for a non-admin.
  begin
    perform public.record_admin_stats();
    fails := fails + 1; out := out || ' FAIL admin_stats_non_admin;';
  exception when others then
    get stacked diagnostics h = message_text;
    if h = 'Admin with two-factor required.' then out := out || ' ok admin_stats_non_admin;';
    else fails := fails + 1; out := out || ' FAIL admin_stats_non_admin:' || sqlerrm || ';'; end if;
  end;

  -- 11b. The member deletes one report: it leaves the record at once and is queued.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  v := public.record_add_manual(null, '{"collected_at":"2026-11-02T09:00:00Z"}', '[{"label":"Iron","value":"14"}]');
  rep2 := (v ->> 'report_id')::uuid;
  perform public.record_verify(array[(public.record_get_drafts() -> 0 -> 'items' -> 0 ->> 'id')::uuid]);
  perform public.record_release_report(rep2);
  select count(*) into n from public.observations where diagnostic_report_id = rep2;
  if n = 1 then out := out || ' ok second_report_visible;'; else fails := fails + 1; out := out || ' FAIL second_report_visible:' || n || ';'; end if;
  perform public.record_delete_report(rep2);
  select count(*) into n from public.observations where diagnostic_report_id = rep2;
  if n = 0 then out := out || ' ok deleted_report_hidden;'; else fails := fails + 1; out := out || ' FAIL deleted_report_hidden:' || n || ';'; end if;
  select count(*) into n from public.observations where diagnostic_report_id = rep;
  if n = 2 then out := out || ' ok other_report_kept;'; else fails := fails + 1; out := out || ' FAIL other_report_kept:' || n || ';'; end if;

  -- 11c. Values nobody confirmed go after 30 days, and not before. The report stays.
  v := public.record_add_manual(null, '{"collected_at":"2026-11-03T09:00:00Z"}', '[{"label":"Old","value":"1"},{"label":"New","value":"2"},{"label":"Checked","value":"3"}]');
  rep2 := (v ->> 'report_id')::uuid;
  select array_agg((x ->> 'id')::uuid) into obs from jsonb_array_elements(public.record_get_drafts() -> 0 -> 'items') x
   where x ->> 'label' = 'Checked';
  perform public.record_verify(obs);
  execute 'reset role';
  update public.observations set created_at = now() - interval '31 days' where diagnostic_report_id = rep2 and source_biomarker_label in ('Old', 'Checked');
  update public.observations set created_at = now() - interval '29 days' where diagnostic_report_id = rep2 and source_biomarker_label = 'New';
  update public.observations set created_at = now() - interval '31 days' where diagnostic_report_id = rep;
  perform private.record_retention_run();
  if (select string_agg(source_biomarker_label, ',' order by source_biomarker_label) from public.observations where diagnostic_report_id = rep2) = 'Checked,New'
     and exists (select 1 from public.diagnostic_reports where id = rep2)
     and (select count(*) from public.observations where diagnostic_report_id = rep) = 3
  then out := out || ' ok unverified_expire_after_30_days;';
  else fails := fails + 1; out := out || ' FAIL unverified_expire_after_30_days;'; end if;
  execute 'set local role authenticated';

  -- 12. Withdraw storage consent: record hidden at once.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.record_withdraw_consent('health_record_storage');
  select count(*) into n from public.observations;
  if n = 0 then out := out || ' ok withdraw_hides;'; else fails := fails + 1; out := out || ' FAIL withdraw_hides;'; end if;
  select count(*) into n from public.clinical_consent_records
   where user_id = a and revoked_at is null;
  if n = 0 then out := out || ' ok withdraw_revokes_all;'; else fails := fails + 1; out := out || ' FAIL withdraw_revokes_all:' || n || ';'; end if;

  -- 13. As owner: queue rows exist, audit rows hold no values.
  execute 'reset role';
  select count(*) into n from private.record_purge_queue where user_id = a and completed_at is null;
  if n >= 2 then out := out || ' ok purge_queued:' || n || ';'; else fails := fails + 1; out := out || ' FAIL purge_queued:' || n || ';'; end if;
  select count(*) into n from public.audit_logs
   where purpose = 'my_health_record' and (new_data is not null or old_data is not null);
  if n = 0 then out := out || ' ok audit_ids_only;'; else fails := fails + 1; out := out || ' FAIL audit_ids_only;'; end if;

  -- No row at all holds no values either: each table must have left one, with who did it.
  select count(distinct table_name) into n from public.audit_logs
   where purpose = 'my_health_record' and user_id = a and record_id is not null
     and table_name in ('health_profiles', 'source_documents', 'diagnostic_reports', 'observations', 'clinical_consent_records');
  if n = 5 then out := out || ' ok audit_rows_written;'; else fails := fails + 1; out := out || ' FAIL audit_rows_written:' || n || ';'; end if;
  select count(*) into n from cron.job where jobname = 'record-purge-hourly' and command like '%/functions/v1/record-purge%';
  if n = 1 then out := out || ' ok purge_scheduled;'; else fails := fails + 1; out := out || ' FAIL purge_scheduled;'; end if;

  -- 14. Retention run completes the file-free report; the upload waits for record-purge.
  perform private.record_retention_run();
  select count(*) into n from public.diagnostic_reports where id = rep;
  if n = 0 then out := out || ' ok report_purged;'; else fails := fails + 1; out := out || ' FAIL report_purged;'; end if;
  select count(*) into n from public.source_documents d join public.health_profiles p on p.id = d.health_profile_id where p.user_id = a;
  if n = 1 then out := out || ' ok file_waits_for_storage_purge;'; else fails := fails + 1; out := out || ' FAIL file_waits:' || n || ';'; end if;

  -- 15. What record-purge does: claim the file row, then complete it after
  --     the Storage removal. The upload's database rows go with it.
  select count(*) into n from public.record_purge_due(200) d where d.storage_bucket = 'test-results';
  if n >= 1 then out := out || ' ok purge_due_lists_file;'; else fails := fails + 1; out := out || ' FAIL purge_due_lists_file;'; end if;
  perform public.record_purge_complete(q.id)
    from private.record_purge_queue q
   where q.user_id = a and q.completed_at is null and q.storage_path is not null and not q.whole_record;
  perform private.record_retention_run();
  select count(*) into n from public.health_profiles where user_id = a;
  if n = 0 then out := out || ' ok record_fully_purged;'; else fails := fails + 1; out := out || ' FAIL record_fully_purged;'; end if;

  raise exception '%', case when fails = 0 then 'PHR_TEST_PASS' else 'PHR_TEST_FAIL ' || fails end || ' |' || out;
end $$;
