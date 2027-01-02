-- Only an address on an allow list can receive alerts, and only an alert type
-- that is sent can be stored.
-- (Platform audit of 30/12/2026: cc-security-5.)
--
-- Why: the owner's rule is "no new alert recipient addresses". Nothing held
-- it: the Alert routing page took free text, and on 30/12/2026 the table had
-- only a primary key, UNIQUE (email) and the updated_at trigger. Any admin
-- session could add an outside address, which then received failure and
-- incident emails.
--
-- After this:
--   - private.alert_recipient_allowlist holds the addresses that may be
--     recipients. It starts with the addresses that are recipients when this
--     migration runs (one on 30/12/2026, lower case, enabled) and no other.
--     Nobody but the database owner holds a right on it: a new address is a
--     new migration, never a click.
--   - A trigger refuses a recipient whose address is not on the list, and an
--     alert type outside private.routed_alert_types(). It also stores the
--     address trimmed and in lower case, so the same address cannot be added
--     twice in different case. It binds the service role too.
--   - admin_alert_recipient_addresses() gives the Alert routing page the
--     allowed addresses for its select (admin role and two-step sign-in).
--
-- Stored alert types: on 30/12/2026 the one recipient held system_down,
-- system_recovered, cron_failure, rls_failure, backup_restore_failure and
-- soc_incident_opened. All six are sent, so no type is removed. The statement
-- below would take a type that is no longer sent off a row if one were there
-- when this runs, and the change log would record it.
--
-- Live data: one row is added to the new list. No recipient is changed.
--
-- Undo:
--   drop trigger security_alert_recipients_allowed on public.security_alert_recipients;
--   drop function private.alert_recipient_allowed();
--   drop function public.admin_alert_recipient_addresses();
--   drop table private.alert_recipient_allowlist;

create table if not exists private.alert_recipient_allowlist (
  email text primary key check (email <> '' and email = lower(btrim(email))),
  added_at timestamptz not null default now(),
  note text
);
comment on table private.alert_recipient_allowlist is
  'The addresses that may receive alerts. Changed by a migration only.';
alter table private.alert_recipient_allowlist enable row level security;
revoke all on private.alert_recipient_allowlist from public, anon, authenticated, service_role;

insert into private.alert_recipient_allowlist (email, note)
select distinct lower(btrim(r.email)), 'A recipient when the list was made'
from public.security_alert_recipients r
where btrim(r.email) <> ''
on conflict (email) do nothing;

-- A type that is no longer sent leaves the row, in the order the rest had.
update public.security_alert_recipients r
set alert_types = array(
  select t.alert_type
  from unnest(r.alert_types) with ordinality as t (alert_type, position)
  where t.alert_type = any (private.routed_alert_types())
  order by t.position
)
where not (r.alert_types <@ private.routed_alert_types());

create or replace function private.alert_recipient_allowed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_unknown text;
begin
  new.email := lower(btrim(new.email));
  if not exists (select 1 from private.alert_recipient_allowlist a where a.email = new.email) then
    raise exception 'This address is not on the list of allowed alert recipients'
      using errcode = '22023';
  end if;
  select t into v_unknown
  from unnest(new.alert_types) t
  where t is null or t <> all (private.routed_alert_types())
  limit 1;
  if found then
    raise exception 'Unknown alert type: %', coalesce(v_unknown, 'null')
      using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function private.alert_recipient_allowed() from public, anon, authenticated;

drop trigger if exists security_alert_recipients_allowed on public.security_alert_recipients;
create trigger security_alert_recipients_allowed
  before insert or update of email, alert_types on public.security_alert_recipients
  for each row execute function private.alert_recipient_allowed();

create or replace function public.admin_alert_recipient_addresses()
returns table (email text, in_use boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.has_role(auth.uid(), 'admin'::public.app_role) is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;
  return query
    select a.email,
      exists (select 1 from public.security_alert_recipients r where lower(btrim(r.email)) = a.email)
    from private.alert_recipient_allowlist a
    order by a.email;
end;
$$;
comment on function public.admin_alert_recipient_addresses() is
  'The addresses that may receive alerts, and whether each is a recipient now. For the Alert routing page.';
revoke all on function public.admin_alert_recipient_addresses() from public, anon;
grant execute on function public.admin_alert_recipient_addresses() to authenticated;
