-- My Health Record, migration A3: one consent model.
--
-- WHY
--   Two empty consent tables existed (clinical_consent_records, user_consents)
--   and no app code read either, so no upload or AI step checked consent. The
--   governance pack sets two consents: health_record_storage (keep a record)
--   and automated_extraction (read values from a report automatically).
--   clinical_consent_records becomes the single table. user_consents is
--   retired in A8.
--
--   Each consent row records type, wording version, a SHA-256 hash of the
--   wording the user saw, grant and withdrawal times, a hash of the client
--   address and the user agent. One live row per user and type.
--
--   private.record_guard() is the shared check every record RPC runs first:
--   signed in, two-factor session (aal2), gate open for this user, and the
--   named consent live.
--
-- ROLLBACK
--   drop function public.record_withdraw_consent(text);
--   drop function public.record_grant_consent(text, text, text);
--   drop function private.record_guard(text);
--   drop function public.has_live_consent(uuid, text);
--   drop index public.clinical_consent_records_one_live;
--   alter table public.clinical_consent_records
--     drop constraint clinical_consent_records_type_check,
--     drop constraint clinical_consent_records_hash_check,
--     drop column wording_hash;

alter table public.clinical_consent_records
  add column if not exists wording_hash text;

alter table public.clinical_consent_records
  add constraint clinical_consent_records_type_check
  check (consent_type in ('health_record_storage', 'automated_extraction'));

alter table public.clinical_consent_records
  add constraint clinical_consent_records_hash_check
  check (not granted or wording_hash ~ '^[0-9a-f]{64}$');

create unique index if not exists clinical_consent_records_one_live
  on public.clinical_consent_records (user_id, consent_type)
  where granted and revoked_at is null;

create or replace function public.has_live_consent(p_user uuid, p_type text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select exists (
    select 1 from public.clinical_consent_records c
    where c.user_id = p_user
      and c.consent_type = p_type
      and c.granted
      and c.revoked_at is null
      and (c.expires_at is null or c.expires_at > now())
  );
$$;

revoke all on function public.has_live_consent(uuid, text) from public, anon, authenticated;
grant execute on function public.has_live_consent(uuid, text) to service_role;

create or replace function private.record_guard(p_consent text default 'health_record_storage')
returns uuid
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'Sign in required.';
  end if;
  if coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then
    raise exception using errcode = '42501', message = 'Two-factor sign-in required.',
      hint = 'aal2_required';
  end if;
  if not public.personal_health_records_enabled() then
    raise exception using errcode = 'P0001', message = 'My Health Record is not available yet.',
      hint = 'gate_closed';
  end if;
  if p_consent is not null and not public.has_live_consent(v_uid, p_consent) then
    raise exception using errcode = '42501', message = 'Consent required.',
      hint = 'consent_required:' || p_consent;
  end if;
  return v_uid;
end;
$$;

revoke all on function private.record_guard(text) from public, anon, authenticated;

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
  v_ip text := split_part(coalesce(v_headers ->> 'x-forwarded-for', ''), ',', 1);
  v_id uuid;
begin
  if p_type not in ('health_record_storage', 'automated_extraction') then
    raise exception using errcode = '22023', message = 'Unknown consent type.';
  end if;
  if coalesce(p_version, '') = '' or coalesce(p_wording_hash, '') !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'Consent version and wording hash required.';
  end if;
  if p_type = 'automated_extraction'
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
    case when v_ip = '' then null else encode(sha256(convert_to(btrim(v_ip), 'UTF8')), 'hex') end,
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
  v_uid uuid := (select auth.uid());
begin
  -- Withdrawal must always work, so it does not require two-factor or the gate.
  if v_uid is null then
    raise exception using errcode = '42501', message = 'Sign in required.';
  end if;
  if p_type not in ('health_record_storage', 'automated_extraction') then
    raise exception using errcode = '22023', message = 'Unknown consent type.';
  end if;
  update public.clinical_consent_records
     set revoked_at = now()
   where user_id = v_uid
     and granted and revoked_at is null
     and (consent_type = p_type
          or (p_type = 'health_record_storage' and consent_type = 'automated_extraction'));
end;
$$;

revoke all on function public.record_grant_consent(text, text, text) from public, anon;
revoke all on function public.record_withdraw_consent(text) from public, anon;
grant execute on function public.record_grant_consent(text, text, text) to authenticated;
grant execute on function public.record_withdraw_consent(text) to authenticated;
