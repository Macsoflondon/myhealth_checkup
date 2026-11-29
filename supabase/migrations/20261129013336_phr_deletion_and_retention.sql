-- My Health Record, migration A6: deletion and retention.
--
-- WHY
--   The activation review of 29 November 2026 found no deletion path for
--   health records. The governance pack requires: delete one report or the
--   whole record at any time, withdrawal of Consent 1 deletes the record,
--   deletion completes within 30 days, and unverified extracted values go
--   after 30 days while the report itself stays.
--
--   Deletion hides data at once and queues the rest. Database rows for a
--   report go when its queue row completes. Files in the test-results bucket
--   must be removed through the Storage API, so the record-purge edge function
--   (build brief B2) works the queue and calls record_purge_complete() for
--   each row. Its cron job is added with that function, so pg_cron never calls
--   a function that does not exist yet. Queue rows with no file complete
--   here, in SQL, on the daily retention job.
--
--   record_withdraw_consent() is redefined: withdrawing health_record_storage
--   now also deletes the record. Withdrawal and deletion need a signed-in,
--   two-factor session, the same as granting, but never the gate, so a user
--   can always leave even if the gate later closes.
--
--   source_documents.retained_until stays empty: retention is event-based
--   (until the user deletes or withdraws), not a fixed date.
--
-- ROLLBACK
--   select cron.unschedule('record-retention-daily');
--   Drop the functions below, restore A3's record_withdraw_consent(), and
--   drop table private.record_purge_queue.

create table if not exists private.record_purge_queue (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  health_profile_id uuid,
  source_document_id uuid,
  diagnostic_report_id uuid,
  storage_bucket text,
  storage_path text,
  whole_record boolean not null default false,
  reason text not null,
  requested_at timestamptz not null default now(),
  due_at timestamptz not null default now(),
  attempts integer not null default 0,
  last_error text,
  completed_at timestamptz
);

create index if not exists record_purge_queue_due
  on private.record_purge_queue (due_at) where completed_at is null;

alter table private.record_purge_queue enable row level security;
revoke all on table private.record_purge_queue from public, anon, authenticated;
grant all on table private.record_purge_queue to service_role;

-- Session check for deletion and withdrawal: signed in and two-factor, no gate.
create or replace function private.record_leave_guard()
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
  return v_uid;
end;
$$;
revoke all on function private.record_leave_guard() from public, anon, authenticated;

-- Hide a report now and queue its rows and file.
create or replace function private.record_queue_report(p_user uuid, p_report uuid, p_reason text)
returns void
language plpgsql
volatile
security definer
set search_path to ''
as $$
declare
  v_report record;
begin
  select r.id, r.health_profile_id, r.source_document_id, d.storage_bucket, d.storage_path
    into v_report
  from public.diagnostic_reports r
  join public.health_profiles p on p.id = r.health_profile_id
  left join public.source_documents d on d.id = r.source_document_id
  where r.id = p_report and p.user_id = p_user;
  if v_report.id is null then
    raise exception using errcode = 'P0002', message = 'Report not found.';
  end if;

  update public.diagnostic_reports set status = 'cancelled' where id = v_report.id;

  insert into private.record_purge_queue
    (user_id, health_profile_id, source_document_id, diagnostic_report_id,
     storage_bucket, storage_path, reason)
  values (p_user, v_report.health_profile_id, v_report.source_document_id, v_report.id,
          v_report.storage_bucket, v_report.storage_path, p_reason);
end;
$$;
revoke all on function private.record_queue_report(uuid, uuid, text) from public, anon, authenticated;

-- Hide the whole record now and queue every report and file.
create or replace function private.record_queue_all(p_user uuid, p_reason text)
returns integer
language plpgsql
volatile
security definer
set search_path to ''
as $$
declare
  v_profile uuid;
  v_report uuid;
  v_count integer := 0;
begin
  select id into v_profile from public.health_profiles where user_id = p_user;
  if v_profile is null then
    return 0;
  end if;

  for v_report in
    select r.id from public.diagnostic_reports r
    where r.health_profile_id = v_profile and r.status <> 'cancelled'
  loop
    perform private.record_queue_report(p_user, v_report, p_reason);
    v_count := v_count + 1;
  end loop;

  -- Documents uploaded but never read into a report.
  insert into private.record_purge_queue
    (user_id, health_profile_id, source_document_id, storage_bucket, storage_path, reason)
  select p_user, v_profile, d.id, d.storage_bucket, d.storage_path, p_reason
  from public.source_documents d
  where d.health_profile_id = v_profile
    and not exists (select 1 from public.diagnostic_reports r where r.source_document_id = d.id)
    and not exists (select 1 from private.record_purge_queue q
                    where q.source_document_id = d.id and q.completed_at is null);

  -- The profile itself goes last, once every other row for it has completed.
  insert into private.record_purge_queue (user_id, health_profile_id, whole_record, reason)
  values (p_user, v_profile, true, p_reason);

  return v_count;
end;
$$;
revoke all on function private.record_queue_all(uuid, text) from public, anon, authenticated;

create or replace function public.record_delete_report(p_report_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path to ''
as $$
begin
  perform private.record_queue_report(private.record_leave_guard(), p_report_id, 'member_deleted_report');
end;
$$;

create or replace function public.record_delete_all()
returns integer
language plpgsql
volatile
security definer
set search_path to ''
as $$
begin
  return private.record_queue_all(private.record_leave_guard(), 'member_deleted_record');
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
  if p_type not in ('health_record_storage', 'automated_extraction') then
    raise exception using errcode = '22023', message = 'Unknown consent type.';
  end if;
  update public.clinical_consent_records
     set revoked_at = now()
   where user_id = v_uid
     and granted and revoked_at is null
     and (consent_type = p_type
          or (p_type = 'health_record_storage' and consent_type = 'automated_extraction'));
  if p_type = 'health_record_storage' then
    perform private.record_queue_all(v_uid, 'consent_withdrawn');
  end if;
end;
$$;

-- Due queue rows that need a file deleted, for record-purge. Service role only.
create or replace function public.record_purge_due(p_limit integer default 50)
returns table (queue_id bigint, storage_bucket text, storage_path text)
language sql
volatile
security definer
set search_path to ''
as $$
  update private.record_purge_queue q
     set attempts = q.attempts + 1
   where q.id in (
     select id from private.record_purge_queue
     where completed_at is null and due_at <= now()
       and storage_path is not null and not whole_record
     order by due_at
     limit greatest(1, least(p_limit, 200))
     for update skip locked
   )
  returning q.id, q.storage_bucket, q.storage_path;
$$;

-- Delete the database rows for one queue row once its file is gone.
create or replace function public.record_purge_complete(p_queue_id bigint, p_error text default null)
returns void
language plpgsql
volatile
security definer
set search_path to ''
as $$
declare
  v_q private.record_purge_queue;
begin
  select * into v_q from private.record_purge_queue where id = p_queue_id and completed_at is null;
  if v_q.id is null then
    return;
  end if;
  if p_error is not null then
    update private.record_purge_queue set last_error = left(p_error, 500) where id = v_q.id;
    return;
  end if;

  if v_q.whole_record then
    if exists (select 1 from private.record_purge_queue q
               where q.health_profile_id = v_q.health_profile_id
                 and q.completed_at is null and not q.whole_record) then
      return;
    end if;
    delete from public.health_profiles where id = v_q.health_profile_id;
  else
    if v_q.diagnostic_report_id is not null then
      delete from public.diagnostic_reports where id = v_q.diagnostic_report_id;
    end if;
    if v_q.source_document_id is not null then
      delete from public.source_documents where id = v_q.source_document_id;
    end if;
  end if;

  update private.record_purge_queue set completed_at = now(), last_error = null where id = v_q.id;
end;
$$;

-- Daily retention: complete file-free queue rows, expire old unverified values.
create or replace function private.record_retention_run()
returns jsonb
language plpgsql
volatile
security definer
set search_path to ''
as $$
declare
  v_id bigint;
  v_rows integer := 0;
  v_expired integer;
begin
  for v_id in
    select id from private.record_purge_queue
    where completed_at is null and due_at <= now()
      and storage_path is null and not whole_record
    order by due_at
  loop
    perform public.record_purge_complete(v_id);
    v_rows := v_rows + 1;
  end loop;

  for v_id in
    select id from private.record_purge_queue
    where completed_at is null and whole_record
  loop
    perform public.record_purge_complete(v_id);
  end loop;

  delete from public.observations o
  using public.diagnostic_reports r
  where r.id = o.diagnostic_report_id
    and r.status = 'draft'
    and o.verification_status = 'unverified'
    and o.created_at < now() - interval '30 days';
  get diagnostics v_expired = row_count;

  return jsonb_build_object('queue_rows_completed', v_rows, 'unverified_expired', v_expired);
end;
$$;
revoke all on function private.record_retention_run() from public, anon, authenticated;

revoke all on function public.record_delete_report(uuid) from public, anon;
revoke all on function public.record_delete_all() from public, anon;
revoke all on function public.record_withdraw_consent(text) from public, anon;
revoke all on function public.record_purge_due(integer) from public, anon, authenticated;
revoke all on function public.record_purge_complete(bigint, text) from public, anon, authenticated;
grant execute on function public.record_delete_report(uuid) to authenticated;
grant execute on function public.record_delete_all() to authenticated;
grant execute on function public.record_withdraw_consent(text) to authenticated;
grant execute on function public.record_purge_due(integer) to service_role;
grant execute on function public.record_purge_complete(bigint, text) to service_role;

select cron.schedule(
  'record-retention-daily',
  '23 3 * * *',
  $cron$select private.record_retention_run()$cron$
);
