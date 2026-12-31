-- Stand-ins plus scenario checks for docs/access-rules-review-2026-12-28.sql,
-- and for migration 20261231110600, which changes has_role() once more.
-- Run through run-access-rules.sh only. Never load into a real project.
\set ON_ERROR_STOP 1
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
create schema auth; create schema private;
grant usage on schema auth, private, public to anon, authenticated;
create function auth.jwt() returns jsonb language sql stable as
  $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
create function auth.uid() returns uuid language sql stable as
  $$ select (auth.jwt() ->> 'sub')::uuid $$;
create type public.app_role as enum ('admin', 'moderator', 'user');
create table public.user_roles (user_id uuid, role public.app_role);
create table public.user_profiles (user_id uuid, first_name text, account_status text default 'active');
create function private.has_role(_user_id uuid, _role public.app_role) returns boolean
  language sql as 'select false';
create function public.has_role(_user_id uuid, _role public.app_role) returns boolean
  language sql stable set search_path to 'public', 'private' as 'select private.has_role(_user_id, _role)';
create table public.provider_tests (id int primary key, is_active boolean not null);
create table public.tests_master (id int primary key, is_active boolean);
create table public.biomarker_hub (id int, status text not null);
create table public.provider_test_biomarkers (provider_test_id int);
create table public.category_test_mapping (provider_test_id int);
create table public.provider_test_mapping (test_master_id int, availability_status text);
insert into provider_tests values (1, true), (2, false);
insert into tests_master values (1, true), (2, false);
insert into biomarker_hub values (1, 'active'), (2, 'duplicate');
insert into provider_test_biomarkers values (1), (2);
insert into category_test_mapping values (1), (2);
insert into provider_test_mapping values (1, 'available'), (2, 'available'), (1, 'unavailable');
insert into user_roles values ('00000000-0000-0000-0000-00000000000a', 'admin');
insert into user_profiles values ('00000000-0000-0000-0000-00000000000a', 'A', 'active'),
  ('00000000-0000-0000-0000-00000000000b', 'B', 'active');
grant select on all tables in schema public to anon, authenticated;
grant update, delete on public.user_profiles to authenticated;
do $$ declare t text; begin
  foreach t in array array['provider_tests','tests_master','biomarker_hub','provider_test_biomarkers',
    'category_test_mapping','provider_test_mapping'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
create policy "Tests are viewable by everyone" on public.tests_master for select using (is_active = true);
create policy "Provider tests are viewable by everyone" on public.provider_tests for select using (true);
create policy "Public Read Access Hub" on public.biomarker_hub for select using (true);
create policy provider_test_biomarkers_public_read on public.provider_test_biomarkers for select using (true);
create policy "Mappings are publicly readable" on public.category_test_mapping for select using (true);
create policy "Provider tests are viewable by everyone" on public.provider_test_mapping
  for select using (availability_status = 'available');

-- The biomarker lock, as in production, with a test key.
create schema vault;
create table vault.decrypted_secrets (name text, decrypted_secret text);
insert into vault.decrypted_secrets values ('biomarker_lock_key', 'test-key');
create table public.biomarker_lock_state (id int primary key, key_hash text);
insert into public.biomarker_lock_state
  values (1, encode(sha256(convert_to('test-key', 'UTF8')), 'hex'));
create function public.biomarker_ddl_guard() returns event_trigger
  language plpgsql security definer set search_path to 'public' as $$
declare h text; r record; pat constant text := '(biomarker_hub|provider_test_biomarkers)';
begin
  select key_hash into h from biomarker_lock_state where id = 1;
  if encode(sha256(convert_to(coalesce(current_setting('app.biomarker_unlock', true), ''), 'UTF8')), 'hex') = h then
    return;
  end if;
  if tg_event = 'sql_drop' then
    for r in select object_identity from pg_event_trigger_dropped_objects() loop
      if r.object_identity ~ pat then raise exception 'LOCKED: %', r.object_identity using errcode = '42501'; end if;
    end loop;
  else
    for r in select object_identity from pg_event_trigger_ddl_commands() loop
      if r.object_identity ~ pat then raise exception 'LOCKED: %', r.object_identity using errcode = '42501'; end if;
    end loop;
  end if;
end $$;
create event trigger biomarker_ddl_guard_end on ddl_command_end execute function public.biomarker_ddl_guard();
create event trigger biomarker_ddl_guard_drop on sql_drop execute function public.biomarker_ddl_guard();

\i docs/access-rules-review-2026-12-28.sql
-- Twice, to prove it re-runs cleanly. Every check below runs on its has_role().
\set file `ls supabase/migrations/*_has_role_answers_for_the_caller.sql`
\i :file
\set file `ls supabase/migrations/*_has_role_answers_for_the_caller.sql`
\i :file

create function public.counts() returns text language sql as $$
  select concat_ws(',', (select count(*) from provider_tests), (select count(*) from biomarker_hub),
    (select count(*) from provider_test_biomarkers), (select count(*) from category_test_mapping),
    (select count(*) from provider_test_mapping)) $$;
create function public.sign_in(who text, aal text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', '00000000-0000-0000-0000-00000000000' || who, 'aal', aal)::text, false) $$;
create function public.check_is(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL: %', label; end if;
  raise notice 'ok: %', label;
end $$;
create function public.refused(cmd text) returns boolean language plpgsql as $$
begin execute cmd; return false; exception when insufficient_privilege then return true; end $$;

select check_is(coalesce(current_setting('app.biomarker_unlock', true), '') = '', 'the biomarker key is cleared');
select check_is(refused('drop policy "Active biomarkers are publicly readable" on public.biomarker_hub'),
  'the biomarker lock is back on');

set role anon;
select check_is(counts() = '1,1,1,1,1', 'signed-out visitor sees only live catalogue rows');
set role authenticated;
select sign_in('b', 'aal2');
select check_is(counts() = '1,1,1,1,1', 'member sees only live catalogue rows');
select sign_in('a', 'aal1');
select check_is(counts() = '1,1,1,1,1', 'admin without two-step sign-in sees only live rows');
select sign_in('a', 'aal2');
select check_is(counts() = '2,2,2,2,3', 'active admin still sees every row');

reset role;
update user_profiles set account_status = 'suspended' where first_name = 'A';
set role authenticated;
select check_is(not has_role(auth.uid(), 'admin'), 'suspended admin loses the admin role');
select check_is(counts() = '1,1,1,1,1', 'suspended admin sees only live rows');
select check_is(refused($$update user_profiles set account_status = 'active' where user_id = auth.uid()$$),
  'suspended admin cannot reactivate themselves');
select check_is(refused($$delete from user_profiles where user_id = auth.uid()$$),
  'suspended admin cannot delete the suspended profile');
select check_is(not refused($$update user_profiles set first_name = 'C' where first_name = 'B'$$),
  'ordinary profile edits still work');
select check_is(not refused($$delete from user_profiles where first_name = 'C'$$),
  'active user can still delete their profile');
reset role;
update user_profiles set account_status = 'active' where first_name = 'A';
set role authenticated;
select check_is(has_role(auth.uid(), 'admin'), 'reinstated admin regains the role');

-- A signed-in caller is answered about their own account only (20261231110600).
reset role;
insert into user_roles values ('00000000-0000-0000-0000-00000000000b', 'user'),
  ('00000000-0000-0000-0000-00000000000c', 'admin'), ('00000000-0000-0000-0000-00000000000c', 'moderator');
set role authenticated;
select sign_in('a', 'aal2');
select check_is(has_role(auth.uid(), 'admin'), 'an admin with two-step sign-in is still an admin');
select check_is(not has_role('00000000-0000-0000-0000-00000000000c', 'admin'),
  'an admin cannot ask whether another account is an admin');
select check_is(not has_role('00000000-0000-0000-0000-00000000000c', 'moderator')
  and not has_role('00000000-0000-0000-0000-00000000000b', 'user'), 'nor which other roles another account holds');
select sign_in('b', 'aal2');
select check_is(has_role(auth.uid(), 'user') and not has_role(auth.uid(), 'admin'), 'a member is answered about their own roles');
select check_is(not has_role('00000000-0000-0000-0000-00000000000a', 'admin')
  and not has_role('00000000-0000-0000-0000-00000000000c', 'moderator'), 'a member cannot ask about another account');
select check_is(not has_role(null, 'admin') and not has_role(null, 'user'), 'a question about no account is answered no');
select sign_in('c', 'aal1');
select check_is(has_role(auth.uid(), 'moderator') and not has_role(auth.uid(), 'admin'),
  'a role other than admin needs no two-step session, as before');
-- No signed-in user: a server function or a database session. Unchanged.
reset role;
select set_config('request.jwt.claims', '', false);
select check_is(has_role('00000000-0000-0000-0000-00000000000b', 'user')
  and has_role('00000000-0000-0000-0000-00000000000c', 'moderator'),
  'with no signed-in user a role is still answered for any account');
select check_is(not has_role('00000000-0000-0000-0000-00000000000a', 'admin'),
  'and admin is still answered no, because there is no two-step session');
-- This database lets a visitor reach the private schema, which production
-- does not: the function itself must answer no.
select set_config('request.jwt.claims', '{"role":"anon"}', false);
set role anon;
select check_is(not has_role('00000000-0000-0000-0000-00000000000b', 'user')
  and not has_role('00000000-0000-0000-0000-00000000000c', 'moderator')
  and not has_role('00000000-0000-0000-0000-00000000000a', 'admin'), 'a visitor is answered no about any account');
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', false);
select check_is(has_role('00000000-0000-0000-0000-00000000000b', 'user'), 'a server function is still answered for any account');
\echo ALL PASSED
