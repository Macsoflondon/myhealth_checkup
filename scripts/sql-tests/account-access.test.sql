-- Stand-ins plus scenario checks for migration 20261229092700.
-- Run through run-account-access.sh only. Never load into a real project.
\set ON_ERROR_STOP 1
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
create schema auth; create schema private;
grant usage on schema auth, private, public to anon, authenticated, service_role;
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table public.user_profiles (user_id uuid primary key, first_name text, account_status text default 'active');
create table public.organisations (id uuid primary key, name text);
create table public.organisation_members (organisation_id uuid, user_id uuid, is_active boolean default true);
create table public.data_sharing_grants (
  id uuid primary key default gen_random_uuid(), user_id uuid not null, recipient_email text not null,
  recipient_org text, scope jsonb not null default '{}', purpose text not null, access_token_hash text not null,
  status text not null default 'active', granted_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days', revoked_at timestamptz,
  revoked_reason text, last_accessed_at timestamptz, access_count int not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.fhir_export_jobs (
  id uuid primary key default gen_random_uuid(), user_id uuid not null, status text not null default 'accepted',
  expires_at timestamptz not null default now() + interval '7 days');
create function private.is_org_member(_org_id uuid) returns boolean language sql as 'select false';
create function public.touch() returns trigger language plpgsql as
  $$ begin new.updated_at := clock_timestamp(); return new; end $$;
create trigger update_data_sharing_grants_updated_at before update on public.data_sharing_grants
  for each row execute function public.touch();
grant select, insert, update, delete, truncate on all tables in schema public to authenticated, service_role;
alter table public.user_profiles enable row level security;
alter table public.organisations enable row level security;
alter table public.data_sharing_grants enable row level security;
alter table public.fhir_export_jobs enable row level security;
-- As on live before the change.
create policy own_read on public.user_profiles for select to authenticated using (user_id = auth.uid());
create policy "Users can update their own profile" on public.user_profiles for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "organisations member read" on public.organisations for select to authenticated
  using (private.is_org_member(id));
create policy sharing_grants_own_read on public.data_sharing_grants for select to authenticated using (user_id = auth.uid());
create policy sharing_grants_own_insert on public.data_sharing_grants for insert to authenticated with check (user_id = auth.uid());
create policy sharing_grants_own_update on public.data_sharing_grants for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy fhir_jobs_own_read on public.fhir_export_jobs for select to authenticated using (user_id = auth.uid());
create policy fhir_jobs_own_insert on public.fhir_export_jobs for insert to authenticated with check (user_id = auth.uid());
create policy fhir_jobs_own_update on public.fhir_export_jobs for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

\set me '00000000-0000-0000-0000-00000000000a'
insert into user_profiles values (:'me', 'A', 'active');
insert into organisations values (:'me', 'Clinic'), ('00000000-0000-0000-0000-00000000000f', 'Other');
insert into organisation_members values (:'me', :'me');

\i supabase/migrations/20261229092700_protect_account_access_and_sharing_history.sql

create function public.check_is(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL: %', label; end if;
  raise notice 'ok: %', label;
end $$;
create function public.refused(cmd text) returns boolean language plpgsql as $$
begin execute cmd; return false; exception when insufficient_privilege then return true; end $$;
create function public.changed(cmd text) returns int language plpgsql as $$
declare n int; begin execute cmd; get diagnostics n = row_count; return n; end $$;

select set_config('test.uid', :'me', false);
set role authenticated;
select check_is(changed($$update user_profiles set first_name = 'B'$$) = 1, 'an active user can edit their profile');
select check_is((select string_agg(name, ',') from organisations) = 'Clinic', 'an active member reads only their organisation');

reset role; update organisation_members set is_active = false; set role authenticated;
select check_is((select count(*) from organisations) = 0, 'a membership that ended reads nothing');
reset role; update organisation_members set is_active = true;

update user_profiles set account_status = null; set role authenticated;
select check_is(changed($$update user_profiles set first_name = 'B'$$) = 1, 'an account with no status counts as active');

reset role; update user_profiles set account_status = 'suspended'; set role authenticated;
select check_is(changed($$update user_profiles set first_name = 'C'$$) = 0, 'a suspended user cannot edit their profile');
select check_is((select count(*) from organisations) = 0, 'a suspended member reads no organisation');

reset role; update user_profiles set account_status = 'active'; set role authenticated;
select check_is((select count(*) from organisations) = 1, 'a reinstated member reads it again');

insert into data_sharing_grants
  (user_id, recipient_email, purpose, access_token_hash, status, granted_at, revoked_at, revoked_reason, last_accessed_at, access_count)
  values (:'me', 'gp@example.test', 'Follow-up', 'h', 'revoked', '2020-01-01', '2020-01-01', 'x', '2020-01-01', 99);
select check_is((select status = 'active' and granted_at > now() - interval '1 minute' and revoked_at is null
  and revoked_reason is null and last_accessed_at is null and access_count = 0 from data_sharing_grants),
  'a new grant starts with a clean history whatever the caller sends');
select check_is(refused('update data_sharing_grants set access_count = 0'), 'the owner cannot edit the access count');
select check_is(refused('update data_sharing_grants set last_accessed_at = now()'), 'the owner cannot edit the last access');
select check_is(refused($$update data_sharing_grants set status = 'revoked', granted_at = '2020-01-01'$$),
  'the owner cannot rewrite the grant date while revoking');

reset role; set role service_role;
update data_sharing_grants set access_count = 3, last_accessed_at = now();
reset role; set role authenticated;
select check_is((select access_count = 3 from data_sharing_grants), 'the server can record an access');

update data_sharing_grants set status = 'revoked', revoked_reason = 'first', revoked_at = '2020-01-01';
select check_is((select status = 'revoked' and revoked_reason = 'first' and revoked_at > now() - interval '1 minute'
  from data_sharing_grants), 'the owner can revoke, with the real time recorded');
select check_is(refused($$update data_sharing_grants set revoked_reason = 'second'$$), 'the reason cannot be replaced later');
select check_is(refused($$update data_sharing_grants set status = 'active'$$), 'a revoked grant cannot be reopened');
select check_is(refused('delete from data_sharing_grants') and refused('truncate data_sharing_grants'),
  'the owner cannot erase the history');

insert into fhir_export_jobs (user_id) values (:'me');
select check_is(refused($$update fhir_export_jobs set expires_at = '2099-01-01'$$), 'the owner cannot extend an export');
reset role; set role service_role;
select check_is(changed($$update fhir_export_jobs set status = 'completed'$$) = 1, 'the server can complete an export');
\echo ALL PASSED
