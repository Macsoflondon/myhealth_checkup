-- Alert emails: every attempt is recorded, and the owner receives every type.
--
-- What was wrong: security_alert_recipients held one row, for system_down and
-- system_recovered only. The other four types had no recipient. For those,
-- security-alert-notify answered 200 and logged a success, so a high-severity
-- incident on 23/12/2026 reached no one and nothing showed it.
--
-- Live rows changed: 1 in security_alert_recipients (the owner's own row, from
-- two types to six), 1 added to audit_retention_policy. No address is added.
-- Works in either order with the new security-alert-notify: the old function
-- never writes the table, the new one only logs when the table is missing.
--
-- Undo:
--   update public.security_alert_recipients
--      set alert_types = array['system_down','system_recovered']
--    where id = 'de25b525-3e2f-4fa3-bb7f-06541a7661c3';
--   delete from public.audit_retention_policy where source = 'alert_deliveries';
--   drop table public.alert_deliveries;
--   drop function private.routed_alert_types();
-- Tests: scripts/sql-tests/run-system-health.sh, src/lib/admin/alert-types.test.ts

-- 1. One row per alert email attempt, with its real outcome. No address and no
-- message text: the subject, how many addresses took it, and why not.
create table if not exists public.alert_deliveries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  alert_type text not null,
  subject text not null,
  outcome text not null,
  recipients integer not null default 0,
  sender text,
  provider_status integer,
  error text,
  constraint alert_deliveries_outcome_check
    check (outcome in ('sent', 'no_recipient', 'refused', 'failed')),
  constraint alert_deliveries_sent_check
    check ((outcome = 'sent') = (recipients > 0)),
  constraint alert_deliveries_subject_check check (char_length(subject) <= 300),
  constraint alert_deliveries_error_check check (char_length(error) <= 500)
);
create index if not exists alert_deliveries_created_idx
  on public.alert_deliveries (created_at desc);

comment on table public.alert_deliveries is
  'One row per alert email attempt, written by security-alert-notify and, when an email cannot be handed over, by the health check. outcome: sent (the email service accepted it), no_recipient, refused or failed.';

alter table public.alert_deliveries enable row level security;
revoke all on public.alert_deliveries from public, anon, authenticated, service_role;
grant select on public.alert_deliveries to authenticated;
grant select, insert on public.alert_deliveries to service_role;

drop policy if exists alert_deliveries_admin_read on public.alert_deliveries;
create policy alert_deliveries_admin_read on public.alert_deliveries
  for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'::public.app_role));
drop policy if exists alert_deliveries_read_requires_mfa on public.alert_deliveries;
create policy alert_deliveries_read_requires_mfa on public.alert_deliveries
  as restrictive for select to authenticated
  using (((select auth.jwt()) ->> 'aal') = 'aal2');

-- Deleted with the other audit records by apply_audit_retention().
insert into public.audit_retention_policy (source, time_column, retention_days, notes)
select 'alert_deliveries', 'created_at', 400, 'Alert emails: outcome and reason, no address'
where not exists (
  select 1 from public.audit_retention_policy where source = 'alert_deliveries');

-- 2. The alert types that are emailed to recipients by type. Same list as
-- ROUTED_ALERT_TYPES in supabase/functions/security-alert-notify/alerts.ts.
create or replace function private.routed_alert_types()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'cron_failure',
    'rls_failure',
    'backup_restore_failure',
    'system_down',
    'system_recovered',
    'soc_incident_opened'
  ]
$$;
revoke all on function private.routed_alert_types() from public, anon, authenticated, service_role;

-- 3. The owner's existing row receives all of them. By id, so no other row and
-- no other address can change. Types already on the row stay.
update public.security_alert_recipients r
   set alert_types = r.alert_types || (
     select array_agg(t.type order by t.place)
     from unnest(private.routed_alert_types()) with ordinality t(type, place)
     where t.type <> all (r.alert_types))
 where r.id = 'de25b525-3e2f-4fa3-bb7f-06541a7661c3'
   and not (r.alert_types @> private.routed_alert_types());
