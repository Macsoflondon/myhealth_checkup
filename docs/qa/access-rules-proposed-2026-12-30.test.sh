#!/usr/bin/env bash
# Tries docs/qa/access-rules-proposed-2026-12-30.sql on a throwaway database
# with stand-in tables, twice, then checks what each role can and cannot do.
# Needs a disposable PostgreSQL 14+ server (PGHOST, PGPORT, PGUSER), as the
# suites under scripts/sql-tests do. Never point it at a real project.
#   bash docs/qa/access-rules-proposed-2026-12-30.test.sh
DB=proposal_test
psql -qc "drop database if exists $DB" -c "create database $DB" >/dev/null
q() { PGOPTIONS="-c client_min_messages=warning" psql -d $DB -q -v ON_ERROR_STOP=1 "$@"; }
q -f scripts/sql-tests/supabase-stubs.sql >/dev/null
q >/dev/null <<'SQL'
drop table if exists public.admin_activity_log, public.edge_function_logs, public.security_alert_recipients, public.mfa_backup_codes, public.audit_logs cascade;
create table public.admin_activity_log (id uuid primary key default gen_random_uuid(), admin_user_id uuid, action text not null, resource_type text not null, resource_id text, resource_name text, old_value jsonb, new_value jsonb, ip_address text, user_agent text, session_id text, success boolean, error_message text, created_at timestamptz not null default now());
create table public.edge_function_logs (id uuid primary key default gen_random_uuid(), function_name text, status text, created_at timestamptz not null default now());
create table public.security_alert_recipients (id uuid primary key default gen_random_uuid(), email text not null, label text, alert_types text[] not null default '{}', enabled boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.mfa_backup_codes (id uuid primary key default gen_random_uuid(), user_id uuid not null, code_hash text not null, used_at timestamptz, created_at timestamptz not null default now());
create table public.audit_logs (id uuid primary key default gen_random_uuid(), user_id uuid, action text, table_name text, record_id uuid, reason_code text, purpose text, data_classification text, created_at timestamptz default now());
alter table public.admin_activity_log enable row level security;
alter table public.edge_function_logs enable row level security;
alter table public.security_alert_recipients enable row level security;
alter table public.mfa_backup_codes enable row level security;
alter table public.audit_logs enable row level security;
create policy admin_admin_log on public.admin_activity_log for all to authenticated using (public.has_role((select auth.uid()), 'admin')) with check (public.has_role((select auth.uid()), 'admin'));
create policy admin_edge_fn on public.edge_function_logs for all to authenticated using (public.has_role((select auth.uid()), 'admin'));
create policy recipients_all on public.security_alert_recipients for all to authenticated using (public.has_role((select auth.uid()), 'admin')) with check (public.has_role((select auth.uid()), 'admin'));
create policy own_codes on public.mfa_backup_codes for select to authenticated using (auth.uid() = user_id);
create policy no_insert on public.audit_logs for insert to authenticated with check (false);
grant select, insert, update, delete on public.admin_activity_log, public.edge_function_logs, public.security_alert_recipients, public.audit_logs to authenticated;
grant select on public.mfa_backup_codes to authenticated;
grant all on all tables in schema public to service_role;
create function public.log_data_access_with_reason(_table_name text, _record_id uuid, _reason_code text, _purpose text default null, _classification text default 'C2') returns uuid language plpgsql set search_path to 'public' as $f$
declare _id uuid; begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  insert into public.audit_logs (user_id, action, table_name, record_id, reason_code, purpose, data_classification) values (auth.uid(), 'READ', _table_name, _record_id, _reason_code, _purpose, _classification) returning id into _id;
  return _id; end $f$;
grant execute on function public.log_data_access_with_reason(text, uuid, text, text, text) to public;
insert into public.user_roles values ('00000000-0000-0000-0000-000000000001', 'admin');
insert into public.mfa_backup_codes (user_id, code_hash) values ('00000000-0000-0000-0000-000000000001', 'hash');
SQL
for pass in 1 2; do q -f docs/qa/access-rules-proposed-2026-12-30.sql >/dev/null; done
PGOPTIONS="-c client_min_messages=notice" psql -d $DB -q -v ON_ERROR_STOP=1 <<'SQL' 2>&1 | grep -E "ok:|FAIL|ERROR|error"
create function pg_temp.ok(p boolean, l text) returns void language plpgsql as $$ begin if p is distinct from true then raise exception 'FAIL %', l; end if; raise notice 'ok: %', l; end $$;
create function pg_temp.fails(p_sql text) returns boolean language plpgsql as $$ begin execute p_sql; return false; exception when others then return true; end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","aal":"aal2"}', false);
set role authenticated;
insert into public.admin_activity_log (admin_user_id, action, resource_type) values ('00000000-0000-0000-0000-000000000009', 'x', 'y');
select pg_temp.ok((select admin_user_id = '00000000-0000-0000-0000-000000000001' from public.admin_activity_log where action = 'x'), 'a signed-in admin''s log row names that admin, whatever it claimed');
select pg_temp.ok(pg_temp.fails('update public.admin_activity_log set action = ''z'''), 'a session cannot edit the admin log');
select pg_temp.ok(pg_temp.fails('delete from public.admin_activity_log'), 'a session cannot delete from the admin log');
select pg_temp.ok(pg_temp.fails('insert into public.edge_function_logs (function_name) values (''f'')'), 'a session cannot write the function log');
select pg_temp.ok((select count(*) >= 0 from public.edge_function_logs), 'an admin can still read the function log');
insert into public.security_alert_recipients (email, alert_types) values ('a@example.test', '{system_down}');
update public.security_alert_recipients set enabled = false where email = 'a@example.test';
delete from public.security_alert_recipients where email = 'a@example.test';
select pg_temp.ok((select array_agg(action order by created_at, action) = array['alert_recipient_delete','alert_recipient_insert','alert_recipient_update'] or count(*) = 3 from public.admin_activity_log where resource_type = 'security_alert_recipients'), 'each recipient change leaves one log row');
select pg_temp.ok((select bool_and(admin_user_id = '00000000-0000-0000-0000-000000000001') from public.admin_activity_log where resource_type = 'security_alert_recipients'), 'and names the admin who made it');
select pg_temp.ok((select new_value ->> 'enabled' = 'false' and old_value ->> 'enabled' = 'true' from public.admin_activity_log where action = 'alert_recipient_update'), 'with the old and new values');
select pg_temp.ok(public.log_data_access_with_reason('observations', gen_random_uuid(), 'export') is not null, 'a signed-in user can record a read of health data');
select pg_temp.ok(pg_temp.fails('insert into public.audit_logs (action) values (''READ'')'), 'and still cannot write the audit log directly');
select pg_temp.ok(pg_temp.fails('select code_hash from public.mfa_backup_codes'), 'a session cannot read a backup code hash');
select pg_temp.ok((select count(*) = 1 from (select id, used_at from public.mfa_backup_codes) c), 'and can still see that its codes exist');
reset role;
set role anon;
select pg_temp.ok(pg_temp.fails('select public.log_data_access_with_reason(''t'', gen_random_uuid(), ''why'')'), 'a visitor cannot call the read log');
reset role;
set role service_role;
select set_config('request.jwt.claims', '', false);
insert into public.admin_activity_log (admin_user_id, action, resource_type) values ('00000000-0000-0000-0000-000000000009', 'svc', 'y');
reset role;
select pg_temp.ok((select admin_user_id = '00000000-0000-0000-0000-000000000009' from public.admin_activity_log where action = 'svc'), 'a server function keeps the admin it was told to record');
SQL
psql -qc "drop database if exists $DB" >/dev/null
