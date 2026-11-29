-- Scenario test for My Health Record migrations A1 to A8 (29 Nov 2026).
-- Runs as one DO block and always ends by raising an exception, so every
-- change rolls back. The exception message is the result: it starts with
-- PHR_TEST_PASS or PHR_TEST_FAIL and lists each check.
-- Needs two existing rows in auth.users; replace the two IDs to run elsewhere.
do $$
declare
  a uuid := '16609409-7504-47ad-bff1-c5b1d057cab9';
  b uuid := 'd9f18008-53f2-4bc5-a034-a12954445370';
  hash text := repeat('a', 64);
  out text := '';
  fails integer := 0;
  v jsonb;
  rep uuid;
  obs uuid[];
  n integer;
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
  exception when others then out := out || ' ok upload_without_consent;'; end;

  -- 3. Extraction consent refused before storage consent.
  begin
    perform public.record_grant_consent('automated_extraction', '1.0', hash);
    fails := fails + 1; out := out || ' FAIL extraction_before_storage;';
  exception when others then out := out || ' ok extraction_before_storage;'; end;

  -- 4. Grant storage consent, upload, add manual results.
  perform public.record_grant_consent('health_record_storage', '1.0', hash);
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

  -- 6. Release refused while values are unverified.
  begin
    perform public.record_release_report(rep);
    fails := fails + 1; out := out || ' FAIL release_unverified;';
  exception when others then out := out || ' ok release_unverified;'; end;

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
  exception when others then out := out || ' ok direct_write;'; end;

  -- 9. B sees nothing of A's and cannot act on it.
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.observations;
  if n = 0 then out := out || ' ok cross_read;'; else fails := fails + 1; out := out || ' FAIL cross_read;'; end if;
  select count(*) into n from public.source_documents;
  if n = 0 then out := out || ' ok cross_read_documents;'; else fails := fails + 1; out := out || ' FAIL cross_read_documents;'; end if;
  begin
    perform public.record_delete_report(rep);
    fails := fails + 1; out := out || ' FAIL cross_delete;';
  exception when others then out := out || ' ok cross_delete;'; end;

  -- 10. A without two-factor is refused.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  begin
    perform public.record_get_drafts();
    fails := fails + 1; out := out || ' FAIL aal1;';
  exception when others then out := out || ' ok aal1;'; end;

  -- 11. Admin stats refused for a non-admin.
  begin
    perform public.record_admin_stats();
    fails := fails + 1; out := out || ' FAIL admin_stats_non_admin;';
  exception when others then out := out || ' ok admin_stats_non_admin;'; end;

  -- 12. Withdraw storage consent: record hidden at once.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.record_withdraw_consent('health_record_storage');
  select count(*) into n from public.observations;
  if n = 0 then out := out || ' ok withdraw_hides;'; else fails := fails + 1; out := out || ' FAIL withdraw_hides;'; end if;

  -- 13. As owner: queue rows exist, audit rows hold no values.
  execute 'reset role';
  select count(*) into n from private.record_purge_queue where user_id = a and completed_at is null;
  if n >= 2 then out := out || ' ok purge_queued:' || n || ';'; else fails := fails + 1; out := out || ' FAIL purge_queued:' || n || ';'; end if;
  select count(*) into n from public.audit_logs
   where purpose = 'my_health_record' and (new_data is not null or old_data is not null);
  if n = 0 then out := out || ' ok audit_ids_only;'; else fails := fails + 1; out := out || ' FAIL audit_ids_only;'; end if;

  -- 14. Retention run completes the file-free report; the upload waits for record-purge.
  perform private.record_retention_run();
  select count(*) into n from public.diagnostic_reports where id = rep;
  if n = 0 then out := out || ' ok report_purged;'; else fails := fails + 1; out := out || ' FAIL report_purged;'; end if;
  select count(*) into n from public.source_documents d join public.health_profiles p on p.id = d.health_profile_id where p.user_id = a;
  if n = 1 then out := out || ' ok file_waits_for_storage_purge;'; else fails := fails + 1; out := out || ' FAIL file_waits:' || n || ';'; end if;

  raise exception '%', case when fails = 0 then 'PHR_TEST_PASS' else 'PHR_TEST_FAIL ' || fails end || ' |' || out;
end $$;
