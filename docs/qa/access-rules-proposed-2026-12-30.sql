-- PROPOSED, NOT APPLIED. Access-rule changes found by the platform audit of
-- 30/12/2026. They change who may write or read security records, so they
-- wait for the owner's yes. This file is not under supabase/migrations and
-- nothing runs it. To apply a part, it is copied into a dated migration.
--
-- Each part stands alone and says how to undo it. All four were run twice on
-- a scratch PostgreSQL 16 database with stand-in tables, and 14 checks of
-- what each role can then do passed:
--   bash docs/qa/access-rules-proposed-2026-12-30.test.sh

-- ---------------------------------------------------------------------------
-- Part 1. The two logs become append-only for a signed-in session.
-- (Finding cc-security-7.)
--
-- Today the policy "admin_admin_log" covers every command, and the role
-- authenticated holds UPDATE and DELETE on admin_activity_log and
-- edge_function_logs. An admin session can therefore rewrite or delete the
-- trail that Audit console and Change log show, and can add a row that names
-- another admin. No row has been changed or deleted so far (0 updates, 0
-- deletes in the table statistics on 30/12/2026).
--
-- After this: a signed-in admin can read both logs and add a row to
-- admin_activity_log, and that row always names the admin who added it.
-- Server functions write with the service role as before. The weekly
-- clean-up runs as the database owner and is unaffected.
-- ---------------------------------------------------------------------------
create or replace function public.admin_activity_log_set_admin()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- A signed-in admin's row names that admin. The service role has no
  -- signed-in user and keeps the admin it was told to record.
  if (select auth.uid()) is not null then
    new.admin_user_id := (select auth.uid());
  end if;
  return new;
end;
$$;

drop trigger if exists admin_activity_log_set_admin on public.admin_activity_log;
create trigger admin_activity_log_set_admin
  before insert on public.admin_activity_log
  for each row execute function public.admin_activity_log_set_admin();

revoke update, delete, truncate on public.admin_activity_log from authenticated, anon;
revoke insert, update, delete, truncate on public.edge_function_logs from authenticated, anon;

-- Undo:
--   drop trigger admin_activity_log_set_admin on public.admin_activity_log;
--   drop function public.admin_activity_log_set_admin();
--   grant update, delete on public.admin_activity_log to authenticated;
--   grant insert, update, delete on public.edge_function_logs to authenticated;

-- ---------------------------------------------------------------------------
-- Part 2. The database records every change to the alert recipients.
-- (Finding cc-security-6.)
--
-- Today the browser writes the change and then, in a second request, a log
-- row. A change made any other way, or one whose log request fails, leaves
-- no trace. This table decides who hears about incidents.
--
-- After this: every insert, update and delete on security_alert_recipients
-- adds one row to admin_activity_log in the same transaction, with the old
-- and new values. If that row cannot be written the change does not happen.
-- The browser's own log call can then be removed, or each change appears
-- twice.
-- ---------------------------------------------------------------------------
create or replace function public.log_alert_recipient_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.admin_activity_log
    (admin_user_id, action, resource_type, resource_id, resource_name, old_value, new_value, success)
  values (
    (select auth.uid()),
    'alert_recipient_' || lower(tg_op),
    'security_alert_recipients',
    coalesce(new.id, old.id)::text,
    coalesce(new.email, old.email),
    case when tg_op = 'INSERT' then null else to_jsonb(old) end,
    case when tg_op = 'DELETE' then null else to_jsonb(new) end,
    true);
  return coalesce(new, old);
end;
$$;
revoke all on function public.log_alert_recipient_change() from public, anon, authenticated;

drop trigger if exists security_alert_recipients_log_change on public.security_alert_recipients;
create trigger security_alert_recipients_log_change
  after insert or update or delete on public.security_alert_recipients
  for each row execute function public.log_alert_recipient_change();

-- Undo:
--   drop trigger security_alert_recipients_log_change on public.security_alert_recipients;
--   drop function public.log_alert_recipient_change();

-- ---------------------------------------------------------------------------
-- Part 3. The record of who read health data can be written again.
-- (Finding DB-1.)
--
-- log_data_access_with_reason() was created as SECURITY DEFINER. Production
-- lost that outside a migration, and the function now runs as the caller,
-- who may not insert into audit_logs. Every call fails, and the FHIR export
-- ignores the failure. The personal health record is switched off, so
-- nothing has gone unrecorded yet. This must be in place before it opens.
-- ---------------------------------------------------------------------------
alter function public.log_data_access_with_reason(text, uuid, text, text, text) security definer;
alter function public.log_data_access_with_reason(text, uuid, text, text, text) set search_path = '';
revoke execute on function public.log_data_access_with_reason(text, uuid, text, text, text) from public, anon;
grant execute on function public.log_data_access_with_reason(text, uuid, text, text, text) to authenticated, service_role;

-- Undo:
--   alter function public.log_data_access_with_reason(text, uuid, text, text, text) security invoker;
--   alter function public.log_data_access_with_reason(text, uuid, text, text, text) set search_path = 'public';
--   grant execute on function public.log_data_access_with_reason(text, uuid, text, text, text) to public;

-- ---------------------------------------------------------------------------
-- Part 4. A signed-in session can no longer read backup-code hashes.
-- (Finding cc-security-11, first step.)
--
-- The hash is an unsalted SHA-256 of a ten-character code. A session at the
-- password step can read it and work the code out offline. No backup code
-- exists today. After this a session can still see that its codes exist and
-- which are used, and cannot read the hash. The two further steps (a salted
-- hash, and an attempt limit and a kept record in mfa-recovery) are code
-- changes and are listed in the audit ledger.
-- ---------------------------------------------------------------------------
revoke select on public.mfa_backup_codes from authenticated;
grant select (id, user_id, used_at, created_at) on public.mfa_backup_codes to authenticated;

-- Undo:
--   revoke select (id, user_id, used_at, created_at) on public.mfa_backup_codes from authenticated;
--   grant select on public.mfa_backup_codes to authenticated;
