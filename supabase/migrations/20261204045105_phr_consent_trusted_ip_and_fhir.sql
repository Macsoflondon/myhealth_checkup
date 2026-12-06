-- My Health Record, migration A3b: trusted consent evidence, FHIR export consent.
--
-- WHY
--   1. record_grant_consent hashed the first entry of X-Forwarded-For. A caller
--      can send that header with any value, so the stored address hash was not
--      evidence. It now uses only CF-Connecting-IP, which Cloudflare sets on
--      every request to the Supabase API and overwrites if a caller sends it,
--      and only when it parses as a single address. Otherwise it stores null.
--   2. A8 removed writes to user_consents, which the fhir-export function used
--      for its consent switch, so granting or withdrawing FHIR export consent
--      failed. FHIR export consent now lives in clinical_consent_records as
--      type fhir_data_export, with the same rules as automated_extraction:
--      two-factor session, gate open, and live health_record_storage consent.
--      Withdrawing health_record_storage also withdraws it, because there is
--      then nothing to export.
--
-- ROLLBACK
--   Re-run the record_grant_consent definition from 20261129013036 and the
--   record_withdraw_consent definition from 20261129013336, then restore the
--   two-type check constraint (after revoking any fhir_data_export rows).

alter table public.clinical_consent_records
  drop constraint clinical_consent_records_type_check;
alter table public.clinical_consent_records
  add constraint clinical_consent_records_type_check
  check (consent_type in ('health_record_storage', 'automated_extraction', 'fhir_data_export'));

create or replace function private.trusted_client_ip_hash()
returns text
language plpgsql
stable
set search_path to ''
as $$
declare
  v_raw text := btrim(coalesce(
    nullif(current_setting('request.headers', true), '')::json ->> 'cf-connecting-ip', ''));
  v_ip text;
begin
  if v_raw = '' or v_raw ~ '[/,\s]' then
    return null;
  end if;
  begin
    v_ip := host(v_raw::inet);
  exception when others then
    return null;
  end;
  return encode(sha256(convert_to(v_ip, 'UTF8')), 'hex');
end;
$$;

revoke all on function private.trusted_client_ip_hash() from public, anon, authenticated;

create or replace function public.record_grant_consent(
  p_type text,
  p_version text,
  p_wording_hash text
)
returns uuid
language plpgsql
volatile
security definer
set search_path to ''
as $$
declare
  v_uid uuid := private.record_guard(null);
  v_headers json := nullif(current_setting('request.headers', true), '')::json;
  v_id uuid;
begin
  if p_type not in ('health_record_storage', 'automated_extraction', 'fhir_data_export') then
    raise exception using errcode = '22023', message = 'Unknown consent type.';
  end if;
  if coalesce(p_version, '') = '' or coalesce(p_wording_hash, '') !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'Consent version and wording hash required.';
  end if;
  if p_type <> 'health_record_storage'
     and not public.has_live_consent(v_uid, 'health_record_storage') then
    raise exception using errcode = '42501', message = 'Consent required.',
      hint = 'consent_required:health_record_storage';
  end if;

  select c.id into v_id from public.clinical_consent_records c
  where c.user_id = v_uid and c.consent_type = p_type and c.granted and c.revoked_at is null;
  if v_id is not null then
    return v_id;
  end if;

  insert into public.clinical_consent_records
    (user_id, consent_type, granted, granted_at, version, wording_hash, ip_hash, user_agent)
  values (
    v_uid, p_type, true, now(), p_version, p_wording_hash,
    private.trusted_client_ip_hash(),
    left(v_headers ->> 'user-agent', 512)
  )
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.record_withdraw_consent(p_type text)
returns void
language plpgsql
volatile
security definer
set search_path to ''
as $$
declare
  v_uid uuid := private.record_leave_guard();
begin
  if p_type not in ('health_record_storage', 'automated_extraction', 'fhir_data_export') then
    raise exception using errcode = '22023', message = 'Unknown consent type.';
  end if;
  update public.clinical_consent_records
     set revoked_at = now()
   where user_id = v_uid
     and granted and revoked_at is null
     and (consent_type = p_type
          or (p_type = 'health_record_storage'
              and consent_type in ('automated_extraction', 'fhir_data_export')));
  if p_type = 'health_record_storage' then
    perform private.record_queue_all(v_uid, 'consent_withdrawn');
  end if;
end;
$$;

revoke all on function public.record_grant_consent(text, text, text) from public, anon;
revoke all on function public.record_withdraw_consent(text) from public, anon;
grant execute on function public.record_grant_consent(text, text, text) to authenticated;
grant execute on function public.record_withdraw_consent(text) to authenticated;
