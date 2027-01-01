-- "Erase a person's data" on the whole schema, run by run-preview-replay.sh:
-- run-erase-person.sh has stand-ins and cannot see a table, a delete rule or a
-- trigger it does not know. One made-up member gets a row in every table with a
-- user_id column, is erased, and is then looked for everywhere.
-- The file rolls everything back. Needs a superuser, to seed past triggers.
begin;
create function pg_temp.ok(p_ok boolean, p_label text) returns void language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception 'FAIL %', p_label; end if;
  raise notice 'ok: %', p_label;
end $$;
\set id 'e4a5e000-0000-4000-8000-0000000000aa'
\set admin 'e4a5e000-0000-4000-8000-0000000000bb'

select pg_temp.ok((select count(*) > 40 and bool_and(c.confdeltype in ('c', 'n')) from pg_constraint c
    where c.contype = 'f' and c.confrelid = 'auth.users'::regclass),
  'every key to an account says what happens when the account goes, so none refuses it');
select pg_temp.ok(not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname like 'admin\_%' and has_function_privilege('anon', p.oid, 'execute')),
  'a visitor may call no admin function');

-- Seeding skips triggers and foreign keys: only the erasure is under test.
set local session_replication_role = replica;
insert into auth.users (id, email) values (:'id', 'wren@example.test'), (:'admin', 'boss@example.test');
insert into public.user_roles (user_id, role) values (:'id', 'user'), (:'admin', 'admin');
create temp table seeded (store text, problem text);
do $$
declare
  t record; c record; v_cols text; v_vals text;
begin
  for t in
    select distinct k.oid, format('%I.%I', n.nspname, k.relname) as store
    from pg_class k join pg_namespace n on n.oid = k.relnamespace
    join pg_attribute a on a.attrelid = k.oid and a.attname = 'user_id' and a.attnum > 0
    where n.nspname in ('public', 'private') and k.relkind in ('r', 'p') and not k.relispartition
      and k.relname not in ('user_roles', 'record_purge_queue')
  loop
    v_cols := ''; v_vals := '';
    for c in
      select a.attname, format_type(a.atttypid, null) as kind, y.typtype, a.atttypid,
        (select (regexp_match(pg_get_constraintdef(k.oid), '''([^'']+)''::text'))[1] from pg_constraint k
         where k.conrelid = a.attrelid and k.contype = 'c' and a.attnum = any (k.conkey) limit 1) as allowed
      from pg_attribute a join pg_type y on y.oid = a.atttypid
      where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped and a.attidentity = '' and a.attgenerated = ''
        and (a.attname = 'user_id' or (a.attnotnull and not a.atthasdef))
    loop
      v_cols := v_cols || ', ' || quote_ident(c.attname);
      v_vals := v_vals || ', ' || case
        when c.attname = 'user_id' then '''e4a5e000-0000-4000-8000-0000000000aa'''
        when c.typtype = 'e' then quote_literal((select e.enumlabel from pg_enum e where e.enumtypid = c.atttypid limit 1))
        when c.kind = 'uuid' then 'gen_random_uuid()'
        when c.kind like 'timestamp%' then 'now()'
        when c.kind = 'date' then 'current_date'
        when c.kind in ('json', 'jsonb') or c.kind like '%[]' then '''{}'''
        when c.kind = 'boolean' then 'false'
        when c.kind in ('text', 'character varying') then quote_literal(coalesce(c.allowed, 'x'))
        else '1' end;
    end loop;
    begin
      execute format('insert into %s (%s) values (%s)', t.store, substr(v_cols, 3), substr(v_vals, 3));
      insert into seeded values (t.store, null);
    exception when others then
      insert into seeded values (t.store, sqlerrm);
    end;
  end loop;
end $$;
-- What no column above reaches: the copies of other triggers, the sign-in log,
-- and a note the person wrote in another record.
insert into public.audit_logs (action, table_name, new_data) values
  ('INSERT', 'uploaded_test_results', jsonb_build_object('user_id', :'id', 'notes', 'private')),
  ('INSERT', 'health_insights', jsonb_build_object('target_user_id', :'id', 'title', 'private'));
insert into auth.audit_log_entries (id, payload) values (gen_random_uuid(), json_build_object('actor_id', :'id', 'actor_username', 'wren@example.test'));
insert into public.health_insights (user_id, created_by, insight_type, title, description)
values (:'admin', :'id', 'trend', 'in another record', 'x');
insert into public.newsletter_subscribers (email, status) values ('wren@example.test', 'active');
set local session_replication_role = origin;
select pg_temp.ok((select count(*) filter (where problem is null) >= 36 and string_agg(store || ': ' || problem, '; ') is null from seeded),
  coalesce((select string_agg(store || ': ' || problem, '; ') from seeded), (select count(*) from seeded) || ' tables each hold a row of the person'));

select set_config('request.jwt.claims', json_build_object('sub', :'admin', 'aal', 'aal2', 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.ok(public.admin_erase_person('wren@example.test', '', 'Asked for in writing') ->> 'account' = 'member',
  'nothing refuses the erasure of a member with a row in every one of them');
reset role;

create temp table left_behind as
select n.nspname || '.' || k.relname as store
from pg_class k join pg_namespace n on n.oid = k.relnamespace
where n.nspname in ('public', 'private', 'auth', 'storage', 'cache') and k.relkind = 'r'
  and (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %I.%I t where t::text ~* %L',
    n.nspname, k.relname, 'e4a5e000-0000-4000-8000-0000000000aa|wren@'), false, true, '')))[1]::text::int > 0;
select pg_temp.ok((select coalesce(array_agg(store order by store), '{}') = array['private.record_purge_queue', 'public.role_audit_log'] from left_behind),
  'only the deletion queue and the log of roles still hold the id, and nothing holds the address, found: ' || coalesce((select string_agg(store, ', ') from left_behind), 'nothing'));
select pg_temp.ok((select created_by is null from public.health_insights where title = 'in another record'),
  'a note the person wrote in another record stays there, without the writer');
do $$ begin raise notice 'ERASE ON THE WHOLE SCHEMA: ALL PASSED'; end $$;
rollback;
