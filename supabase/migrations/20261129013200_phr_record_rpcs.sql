-- My Health Record, migration A5: record write functions.
--
-- WHY
--   A2 removed direct writes to the record tables. Every write now goes through
--   these SECURITY DEFINER functions, which run private.record_guard() first
--   (signed in, two-factor session, gate open, consent live) and check that
--   every row belongs to the caller's own profile.
--
--   Rules they enforce, from the governance pack:
--   - The record stores no file names and no raw report text.
--   - Extracted and typed values start unverified on a draft report.
--   - A value below 0.90 confidence can only be confirmed on its own.
--   - A correction never overwrites what the report said. It adds a new
--     observation (verification 'corrected') that supersedes the old one,
--     which becomes 'rejected'. private.observations_guard already blocks
--     changes to provenance.
--   - A report becomes visible on charts only once released, and only when
--     every remaining value is confirmed or corrected. The existing read
--     policies already show released reports only, so drafts are read through
--     record_get_draft().
--   Deletion arrives in A6, with the purge queue.
--
-- ROLLBACK
--   Drop the functions created below and the two diagnostic_reports columns.

alter table public.diagnostic_reports
  add column if not exists extraction_route text,
  add column if not exists extraction_version text;

-- Gate check for a named user, for service-role callers with no JWT user.
create or replace function private.phr_enabled_for(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select coalesce((select s.enabled from private.phr_settings s where s.id), false)
      or exists (select 1 from private.phr_test_users t where t.user_id = p_user);
$$;
revoke all on function private.phr_enabled_for(uuid) from public, anon, authenticated;

-- The caller's single self profile, created on first use.
create or replace function private.record_profile_for(p_user uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path to ''
as $$
declare
  v_id uuid;
begin
  select id into v_id from public.health_profiles where user_id = p_user;
  if v_id is null then
    insert into public.health_profiles (user_id, relationship, is_primary)
    values (p_user, 'self', true)
    on conflict (user_id) do nothing;
    select id into v_id from public.health_profiles where user_id = p_user;
  end if;
  return v_id;
end;
$$;
revoke all on function private.record_profile_for(uuid) from public, anon, authenticated;

-- Insert observations for a draft report from a JSON array of items.
create or replace function private.record_insert_items(
  p_profile uuid,
  p_report uuid,
  p_document uuid,
  p_items jsonb,
  p_method public.hi_extraction_method,
  p_collected_at timestamptz,
  p_laboratory text
)
returns integer
language plpgsql
volatile
security definer
set search_path to ''
as $$
declare
  v_item jsonb;
  v_count integer := 0;
  v_conf numeric;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception using errcode = '22023', message = 'At least one result is required.';
  end if;
  if jsonb_array_length(p_items) > 300 then
    raise exception using errcode = '22023', message = 'Too many results in one report.';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    if coalesce(btrim(v_item ->> 'value'), '') = '' then
      raise exception using errcode = '22023', message = 'Each result needs a value.';
    end if;
    v_conf := (v_item ->> 'confidence')::numeric;
    insert into public.observations (
      health_profile_id, diagnostic_report_id, biomarker_id, source_biomarker_label,
      source_value, source_value_numeric, source_unit, source_reference_low,
      source_reference_high, source_reference_text, source_flag, collected_at,
      laboratory_name, method, source_document_id, source_page, source_text,
      extraction_method, extraction_confidence
    ) values (
      p_profile, p_report, (v_item ->> 'biomarker_id')::uuid,
      left(v_item ->> 'label', 200), left(v_item ->> 'value', 100),
      (v_item ->> 'value_numeric')::numeric, left(v_item ->> 'unit', 50),
      (v_item ->> 'range_low')::numeric, (v_item ->> 'range_high')::numeric,
      left(v_item ->> 'range_text', 100), left(v_item ->> 'flag', 20),
      coalesce((v_item ->> 'collected_at')::timestamptz, p_collected_at),
      coalesce(left(v_item ->> 'laboratory', 200), p_laboratory),
      left(v_item ->> 'method', 100), p_document, (v_item ->> 'page')::integer, null,
      p_method, v_conf
    );
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke all on function private.record_insert_items(uuid, uuid, uuid, jsonb, public.hi_extraction_method, timestamptz, text)
  from public, anon, authenticated;

-- 1. Start an upload. Returns the document ID and the storage path to use.
create or replace function public.record_begin_upload(
  p_mime text,
  p_bytes bigint,
  p_sha256 text,
  p_declared_own boolean
)
returns jsonb
language plpgsql
volatile
security definer
set search_path to ''
as $$
declare
  v_uid uuid := private.record_guard('health_record_storage');
  v_profile uuid;
  v_id uuid := gen_random_uuid();
  v_ext text;
  v_path text;
begin
  if p_declared_own is distinct from true then
    raise exception using errcode = '22023', message = 'Only add reports about you.';
  end if;
  v_ext := case p_mime
    when 'application/pdf' then 'pdf'
    when 'image/jpeg' then 'jpg'
    when 'image/png' then 'png'
    when 'image/heic' then 'heic'
    when 'image/heif' then 'heif'
    else null end;
  if v_ext is null then
    raise exception using errcode = '22023', message = 'Upload a PDF, JPEG, PNG or HEIC file.';
  end if;
  if p_bytes is null or p_bytes <= 0 or p_bytes > 20971520 then
    raise exception using errcode = '22023', message = 'Files must be 20 MB or smaller.';
  end if;
  if coalesce(p_sha256, '') !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'A SHA-256 checksum is required.';
  end if;

  v_profile := private.record_profile_for(v_uid);
  v_path := v_uid::text || '/' || v_id::text || '.' || v_ext;

  insert into public.source_documents (
    id, health_profile_id, storage_bucket, storage_path, original_filename,
    mime_type, byte_size, checksum_sha256, uploaded_by
  ) values (
    v_id, v_profile, 'test-results', v_path, null, p_mime, p_bytes, p_sha256, v_uid
  );

  return jsonb_build_object('document_id', v_id, 'storage_path', v_path);
end;
$$;

-- 2. Save extracted drafts. Service role only: called by record-extract.
create or replace function public.record_save_drafts(
  p_document_id uuid,
  p_report jsonb,
  p_items jsonb,
  p_route text,
  p_version text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path to ''
as $$
declare
  v_doc record;
  v_owner uuid;
  v_report uuid;
  v_count integer;
begin
  select d.id, d.health_profile_id, p.user_id into v_doc
  from public.source_documents d
  join public.health_profiles p on p.id = d.health_profile_id
  where d.id = p_document_id;
  if v_doc.id is null then
    raise exception using errcode = 'P0002', message = 'Document not found.';
  end if;
  v_owner := v_doc.user_id;

  if not private.phr_enabled_for(v_owner) then
    raise exception using errcode = 'P0001', message = 'My Health Record is not available yet.',
      hint = 'gate_closed';
  end if;
  if not public.has_live_consent(v_owner, 'health_record_storage')
     or not public.has_live_consent(v_owner, 'automated_extraction') then
    raise exception using errcode = '42501', message = 'Consent required.',
      hint = 'consent_required:automated_extraction';
  end if;
  if exists (select 1 from public.diagnostic_reports r where r.source_document_id = p_document_id) then
    raise exception using errcode = '23505', message = 'This document already has results.';
  end if;

  insert into public.diagnostic_reports (
    health_profile_id, source_document_id, laboratory_name, panel_name,
    collected_at, status, release_policy, extraction_route, extraction_version
  ) values (
    v_doc.health_profile_id, p_document_id, left(p_report ->> 'laboratory', 200),
    left(p_report ->> 'panel', 200), (p_report ->> 'collected_at')::timestamptz,
    'draft', 'manual', left(p_route, 50), left(p_version, 50)
  ) returning id into v_report;

  v_count := private.record_insert_items(
    v_doc.health_profile_id, v_report, p_document_id, p_items, 'pdf_extraction',
    (p_report ->> 'collected_at')::timestamptz, left(p_report ->> 'laboratory', 200)
  );

  return jsonb_build_object('report_id', v_report, 'items', v_count);
end;
$$;

-- 3. Type results in by hand, with or without an uploaded document.
create or replace function public.record_add_manual(
  p_document_id uuid,
  p_report jsonb,
  p_items jsonb
)
returns jsonb
language plpgsql
volatile
security definer
set search_path to ''
as $$
declare
  v_uid uuid := private.record_guard('health_record_storage');
  v_profile uuid := private.record_profile_for(v_uid);
  v_report uuid;
  v_count integer;
begin
  if p_document_id is not null then
    if not exists (select 1 from public.source_documents d
                   where d.id = p_document_id and d.health_profile_id = v_profile) then
      raise exception using errcode = 'P0002', message = 'Document not found.';
    end if;
    select r.id into v_report from public.diagnostic_reports r
    where r.source_document_id = p_document_id and r.status = 'draft';
  end if;

  if v_report is null then
    insert into public.diagnostic_reports (
      health_profile_id, source_document_id, laboratory_name, panel_name,
      collected_at, status, release_policy, extraction_route
    ) values (
      v_profile, p_document_id, left(p_report ->> 'laboratory', 200),
      left(p_report ->> 'panel', 200), (p_report ->> 'collected_at')::timestamptz,
      'draft', 'manual', 'manual_entry'
    ) returning id into v_report;
  end if;

  v_count := private.record_insert_items(
    v_profile, v_report, p_document_id, p_items, 'manual_entry',
    (p_report ->> 'collected_at')::timestamptz, left(p_report ->> 'laboratory', 200)
  );

  return jsonb_build_object('report_id', v_report, 'items', v_count);
end;
$$;

-- Shared: fetch an observation the caller owns, on a draft report.
create or replace function private.record_own_draft_observation(p_user uuid, p_observation uuid)
returns public.observations
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_row public.observations;
begin
  select o.* into v_row
  from public.observations o
  join public.health_profiles p on p.id = o.health_profile_id
  join public.diagnostic_reports r on r.id = o.diagnostic_report_id
  where o.id = p_observation and p.user_id = p_user and r.status = 'draft';
  if v_row.id is null then
    raise exception using errcode = 'P0002', message = 'Result not found on a draft report.';
  end if;
  return v_row;
end;
$$;
revoke all on function private.record_own_draft_observation(uuid, uuid) from public, anon, authenticated;

-- 4. Confirm values against the original.
create or replace function public.record_verify(p_observation_ids uuid[])
returns integer
language plpgsql
volatile
security definer
set search_path to ''
as $$
declare
  v_uid uuid := private.record_guard('health_record_storage');
  v_id uuid;
  v_row public.observations;
  v_bulk boolean := coalesce(array_length(p_observation_ids, 1), 0) > 1;
  v_count integer := 0;
begin
  if coalesce(array_length(p_observation_ids, 1), 0) = 0 then
    raise exception using errcode = '22023', message = 'Choose at least one result.';
  end if;
  foreach v_id in array p_observation_ids loop
    v_row := private.record_own_draft_observation(v_uid, v_id);
    if v_row.verification_status <> 'unverified' then
      continue;
    end if;
    if v_bulk and v_row.extraction_method <> 'manual_entry'
       and coalesce(v_row.extraction_confidence, 0) < 0.90 then
      raise exception using errcode = '22023',
        message = 'Check low-confidence results one at a time.', hint = 'low_confidence_bulk';
    end if;
    update public.observations
       set verification_status = 'confirmed', verified_by = v_uid
     where id = v_id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- 5. Correct a value. Adds a superseding observation, never overwrites.
create or replace function public.record_edit_observation(
  p_observation_id uuid,
  p_value text,
  p_value_numeric numeric,
  p_unit text,
  p_range_low numeric,
  p_range_high numeric,
  p_range_text text,
  p_flag text
)
returns uuid
language plpgsql
volatile
security definer
set search_path to ''
as $$
declare
  v_uid uuid := private.record_guard('health_record_storage');
  v_old public.observations := private.record_own_draft_observation(v_uid, p_observation_id);
  v_new uuid;
begin
  if coalesce(btrim(p_value), '') = '' then
    raise exception using errcode = '22023', message = 'A value is required.';
  end if;
  if v_old.verification_status = 'rejected' then
    raise exception using errcode = '22023', message = 'This result was already replaced.';
  end if;

  insert into public.observations (
    health_profile_id, diagnostic_report_id, biomarker_id, source_biomarker_label,
    source_value, source_value_numeric, source_unit, source_reference_low,
    source_reference_high, source_reference_text, source_flag, collected_at,
    laboratory_name, method, source_document_id, source_page, source_text,
    extraction_method, extraction_confidence, verification_status, verified_by,
    supersedes_observation_id
  ) values (
    v_old.health_profile_id, v_old.diagnostic_report_id, v_old.biomarker_id,
    v_old.source_biomarker_label, left(p_value, 100), p_value_numeric, left(p_unit, 50),
    p_range_low, p_range_high, left(p_range_text, 100), left(p_flag, 20),
    v_old.collected_at, v_old.laboratory_name, v_old.method, v_old.source_document_id,
    v_old.source_page, null, 'manual_entry', null, 'corrected', v_uid, v_old.id
  ) returning id into v_new;

  update public.observations set verification_status = 'rejected' where id = v_old.id;
  return v_new;
end;
$$;

-- 6. Remove a wrongly read row from a draft.
create or replace function public.record_reject_observation(p_observation_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path to ''
as $$
declare
  v_uid uuid := private.record_guard('health_record_storage');
  v_row public.observations := private.record_own_draft_observation(v_uid, p_observation_id);
begin
  update public.observations set verification_status = 'rejected' where id = v_row.id;
end;
$$;

-- 7. Release a fully verified draft so it appears in the record.
create or replace function public.record_release_report(p_report_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path to ''
as $$
declare
  v_uid uuid := private.record_guard('health_record_storage');
begin
  if not exists (
    select 1 from public.diagnostic_reports r
    join public.health_profiles p on p.id = r.health_profile_id
    where r.id = p_report_id and p.user_id = v_uid and r.status = 'draft'
  ) then
    raise exception using errcode = 'P0002', message = 'Draft report not found.';
  end if;
  if not exists (select 1 from public.observations o
                 where o.diagnostic_report_id = p_report_id
                   and o.verification_status in ('confirmed', 'corrected')) then
    raise exception using errcode = '22023', message = 'Confirm at least one result first.';
  end if;
  if exists (select 1 from public.observations o
             where o.diagnostic_report_id = p_report_id
               and o.verification_status = 'unverified') then
    raise exception using errcode = '22023', message = 'Confirm, correct or remove every result first.',
      hint = 'unverified_remaining';
  end if;

  update public.diagnostic_reports
     set status = 'released', released_at = now()
   where id = p_report_id;

  insert into public.result_release_events
    (diagnostic_report_id, from_status, to_status, actor_user_id, actor_kind, reason, policy_applied)
  values (p_report_id, 'draft', 'released', v_uid, 'member', 'member_verified', 'manual');
end;
$$;

-- 8. Read the caller's draft reports and their rows, for the verify screen.
create or replace function public.record_get_drafts()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_uid uuid := private.record_guard('health_record_storage');
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'report_id', r.id,
      'document_id', r.source_document_id,
      'laboratory', r.laboratory_name,
      'collected_at', r.collected_at,
      'created_at', r.created_at,
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', o.id, 'biomarker_id', o.biomarker_id, 'label', o.source_biomarker_label,
          'value', o.source_value, 'unit', o.source_unit,
          'range_low', o.source_reference_low, 'range_high', o.source_reference_high,
          'range_text', o.source_reference_text, 'flag', o.source_flag,
          'confidence', o.extraction_confidence, 'method', o.extraction_method,
          'status', o.verification_status
        ) order by o.created_at)
        from public.observations o
        where o.diagnostic_report_id = r.id and o.verification_status <> 'rejected'
      ), '[]'::jsonb)
    ) order by r.created_at desc)
    from public.diagnostic_reports r
    join public.health_profiles p on p.id = r.health_profile_id
    where p.user_id = v_uid and r.status = 'draft'
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.record_begin_upload(text, bigint, text, boolean) from public, anon;
revoke all on function public.record_save_drafts(uuid, jsonb, jsonb, text, text) from public, anon, authenticated;
revoke all on function public.record_add_manual(uuid, jsonb, jsonb) from public, anon;
revoke all on function public.record_verify(uuid[]) from public, anon;
revoke all on function public.record_edit_observation(uuid, text, numeric, text, numeric, numeric, text, text) from public, anon;
revoke all on function public.record_reject_observation(uuid) from public, anon;
revoke all on function public.record_release_report(uuid) from public, anon;
revoke all on function public.record_get_drafts() from public, anon;

grant execute on function public.record_begin_upload(text, bigint, text, boolean) to authenticated;
grant execute on function public.record_save_drafts(uuid, jsonb, jsonb, text, text) to service_role;
grant execute on function public.record_add_manual(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.record_verify(uuid[]) to authenticated;
grant execute on function public.record_edit_observation(uuid, text, numeric, text, numeric, numeric, text, text) to authenticated;
grant execute on function public.record_reject_observation(uuid) to authenticated;
grant execute on function public.record_release_report(uuid) to authenticated;
grant execute on function public.record_get_drafts() to authenticated;
