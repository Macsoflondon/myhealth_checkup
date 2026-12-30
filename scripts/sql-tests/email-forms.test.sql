-- Scenarios for the complaints table and its admin list (migration
-- 20261231130000). Raises on the first wrong answer.
create function public.check_that(p_ok boolean, p_label text) returns void
language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception 'FAIL %', p_label; end if;
  raise notice 'ok: %', p_label;
end $$;
-- True when the statement is refused for want of a privilege.
create function public.refused(p_sql text) returns boolean
language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when insufficient_privilege then
  return true;
end $$;
-- True when the statement fails with exactly this SQLSTATE.
create function public.breaks(p_sql text, p_state text) returns boolean
language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when others then
  return sqlstate = p_state;
end $$;
-- Signs in as the admin, as another member, or as nobody.
create function public.as_user(p_who text, p_aal text) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', case
    when p_who is null then ''
    else json_build_object(
      'sub', case p_who when 'admin' then '00000000-0000-0000-0000-000000000001'
                        else '00000000-0000-0000-0000-000000000002' end,
      'aal', p_aal)::text end, false);
end $$;
insert into public.user_roles values ('00000000-0000-0000-0000-000000000001', 'admin');

-- ── 1. Who may touch the table ─────────────────────────────────────────────
select check_that(
  (select c.relrowsecurity from pg_class c where c.oid = 'public.consumer_complaints'::regclass)
  and (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'consumer_complaints') = 0,
  'row level security is on and no policy opens the table');
select check_that(
  not has_table_privilege('anon', 'public.consumer_complaints', 'select, insert, update, delete, truncate, references, trigger')
  and not has_table_privilege('authenticated', 'public.consumer_complaints', 'select, insert, update, delete, truncate, references, trigger'),
  'anon and authenticated hold no privilege on it');
select check_that(
  has_table_privilege('service_role', 'public.consumer_complaints', 'select')
  and has_table_privilege('service_role', 'public.consumer_complaints', 'insert')
  and has_table_privilege('service_role', 'public.consumer_complaints', 'update')
  and not has_table_privilege('service_role', 'public.consumer_complaints', 'delete, truncate'),
  'the function''s role may write and stamp a complaint, never delete one');

set role anon;
select check_that(
  refused('select count(*) from public.consumer_complaints')
  and refused($$insert into public.consumer_complaints (reference, category, name, email, message, consent_given_at)
                values ('R-ANON', 'complaint', 'A', 'a@example.test', 'twenty characters or more', now())$$),
  'a visitor can neither read nor write complaints');
select check_that(refused('select public.admin_consumer_complaints()'), 'a visitor cannot call the admin list');
reset role;

-- A signed-in admin reads through the function only.
set role authenticated;
select as_user('admin', 'aal2');
select check_that(
  refused('select count(*) from public.consumer_complaints')
  and refused('update public.consumer_complaints set notified_at = now()')
  and refused('delete from public.consumer_complaints'),
  'a signed-in admin cannot read or change the table directly');
reset role;

-- ── 2. What the function stores ────────────────────────────────────────────
set role service_role;
insert into public.consumer_complaints
  (reference, category, name, email, provider_name, order_ref, message, consent_given_at, notified_at, acknowledged_at, created_at)
values
  ('MHC-A', 'feedback', 'Ann', 'ann@example.test', null, null, 'The thyroid page is clear. Thank you.', now() - interval '3 days', now() - interval '3 days', now() - interval '3 days', now() - interval '3 days'),
  ('MHC-B', 'complaint', 'Bea', 'bea@example.test', 'Medichecks', 'ORD-1', 'My results came late and I have a thyroid condition.', now() - interval '2 days', null, null, now() - interval '2 days'),
  ('MHC-C', 'data_protection', 'Cal', 'cal@example.test', null, null, 'Please delete what you hold about me.', now() - interval '1 day', now() - interval '1 day', null, now() - interval '1 day'),
  ('MHC-D', 'complaint', 'Dee', 'dee@example.test', null, null, 'The price on your page was wrong today.', now() - interval '1 hour', null, null, now() - interval '1 hour');
-- A stamp is an update: the role must be able to make one.
update public.consumer_complaints set notified_at = notified_at where reference = 'MHC-A';
select check_that(
  refused('delete from public.consumer_complaints where reference = ''MHC-A'''),
  'the function''s role cannot delete a complaint');
select check_that(
  breaks($$insert into public.consumer_complaints (reference, category, name, email, message, consent_given_at)
           values ('MHC-A', 'complaint', 'Twin', 't@example.test', 'twenty characters or more', now())$$, '23505'),
  'a reference is used once');
select check_that(
  breaks($$insert into public.consumer_complaints (reference, category, name, email, message, consent_given_at)
           values ('MHC-X1', 'spam', 'X', 'x@example.test', 'twenty characters or more', now())$$, '23514')
  and breaks($$insert into public.consumer_complaints (reference, category, name, email, message, consent_given_at)
               values ('MHC-X2', 'complaint', 'X', 'x@example.test', 'nineteen characters', now())$$, '23514')
  and breaks(format($$insert into public.consumer_complaints (reference, category, name, email, message, consent_given_at)
               values ('MHC-X3', 'complaint', %L, 'x@example.test', 'twenty characters or more', now())$$, repeat('n', 121)), '23514')
  and breaks($$insert into public.consumer_complaints (reference, category, name, email, message)
               values ('MHC-X4', 'complaint', 'X', 'x@example.test', 'twenty characters or more')$$, '23502'),
  'an unknown category, a short message, a long name and a missing consent time are refused');
reset role;

-- What the health check reads: complaints older than 15 minutes that neither
-- reached the support mailbox nor were seen by an admin.
create function public.untold_complaints() returns bigint language sql as $$
  select count(*) from public.consumer_complaints c
  where c.notified_at is null and c.first_seen_at is null
    and c.created_at < now() - interval '15 minutes'
$$;
insert into public.consumer_complaints (reference, category, name, email, message, consent_given_at)
values ('MHC-NEW', 'other', 'New', 'new@example.test', 'Sent a moment ago, not yet emailed.', now());
select check_that(public.untold_complaints() = 2, 'two complaints nobody has been told about, and a new one is given 15 minutes');
delete from public.consumer_complaints where reference = 'MHC-NEW';

-- ── 3. The admin list ──────────────────────────────────────────────────────
set role authenticated;
select as_user(null, null);
select check_that(refused('select public.admin_consumer_complaints()'), 'a signed-out caller is refused');
select as_user('member', 'aal2');
select check_that(refused('select public.admin_consumer_complaints()'), 'a member who is not an admin is refused');
select as_user('admin', 'aal1');
select check_that(refused('select public.admin_consumer_complaints()'), 'an admin without two-step sign-in is refused');
select as_user('admin', 'aal2');
select check_that(
  breaks('select public.admin_consumer_complaints(0)', '22023')
  and breaks('select public.admin_consumer_complaints(501)', '22023')
  and breaks('select public.admin_consumer_complaints(null)', '22023'),
  'a limit outside 1 to 500 is refused');
reset role;
select check_that((select count(*) from public.admin_activity_log) = 0, 'a refused call leaves no view in the change log');

-- First view, limited to two: the two untold complaints, although one of the
-- others is newer.
set role authenticated;
create temp table first_view as select public.admin_consumer_complaints(2) as v;
reset role;
select check_that(
  (select (v ->> 'total')::int = 4 and (v ->> 'not_notified')::int = 2
      and (v ->> 'not_acknowledged')::int = 3 and (v ->> 'untold')::int = 2 from first_view),
  'totals are counted over the whole table, not the listed rows');
select check_that(
  (select array_agg(r ->> 'reference' order by n) from first_view, jsonb_array_elements(v -> 'rows') with ordinality t(r, n))
    = array['MHC-D', 'MHC-B'],
  'complaints nobody has been told about come first and are not cut off by the limit');
select check_that(
  (select bool_and(r -> 'first_seen_at' = 'null') and bool_and(r ->> 'message' is not null and r ->> 'email' like '%@example.test')
     from first_view, jsonb_array_elements(v -> 'rows') r),
  'a listed complaint carries its message and shows it was new to every admin');
select check_that(
  (select count(*) from public.consumer_complaints where first_seen_at is not null) = 2
  and public.untold_complaints() = 0,
  'the view marks what it listed as seen, so the health check clears');
select check_that(
  (select count(*) = 1 and bool_and(l.admin_user_id = '00000000-0000-0000-0000-000000000001'
      and l.action = 'complaints_viewed' and l.resource_type = 'consumer_complaints' and l.success
      and l.new_value = '{"listed": 2, "total": 4, "first_seen_now": 2}'::jsonb)
     from public.admin_activity_log l),
  'the view is written to the change log with who and how many');
-- The id columns are left out of the search: a random id can spell a name.
select check_that(
  (select bool_and(concat_ws(' ', l.action, l.resource_type, l.resource_id, l.resource_name,
                             l.old_value, l.new_value, l.error_message)
                   !~* 'example\.test|thyroid|Bea|Dee|MHC-')
     from public.admin_activity_log l),
  'the change log holds no name, address, reference or message');

-- Second view: nothing is untold now, so the order is newest first.
set role authenticated;
create temp table second_view as select public.admin_consumer_complaints() as v;
reset role;
select check_that(
  (select (v ->> 'untold')::int = 0 and (v ->> 'not_notified')::int = 2 from second_view)
  and (select array_agg(r ->> 'reference' order by n) from second_view, jsonb_array_elements(v -> 'rows') with ordinality t(r, n))
    = array['MHC-D', 'MHC-C', 'MHC-B', 'MHC-A'],
  'a complaint that never reached the mailbox still counts as not notified after it is seen');
select check_that(
  (select array_agg(r ->> 'reference' order by r ->> 'reference') from second_view, jsonb_array_elements(v -> 'rows') r
    where r -> 'first_seen_at' <> 'null') = array['MHC-B', 'MHC-D']
  and (select count(*) from public.consumer_complaints where first_seen_at is null) = 0
  and (select l.new_value from public.admin_activity_log l order by l.created_at desc, l.id limit 1) ->> 'first_seen_now' = '2',
  'each view reports what an admin had seen before it, then marks the rest');

-- An empty table answers with zeros and an empty list.
create temp table held as select * from public.consumer_complaints;
delete from public.consumer_complaints;
set role authenticated;
select check_that(
  public.admin_consumer_complaints() = '{"total": 0, "not_notified": 0, "not_acknowledged": 0, "untold": 0, "rows": []}'::jsonb,
  'an empty table answers with zeros, never null');
reset role;
insert into public.consumer_complaints select * from held;

-- ── 4. Kept 24 months, then deleted by the shared clean-up ─────────────────
select check_that(
  (select count(*) = 1 and bool_and(p.retention_days = 731 and p.time_column = 'created_at')
     from public.audit_retention_policy p where p.source = 'consumer_complaints'),
  'one retention rule, added once however often the migration runs');
insert into public.consumer_complaints (reference, category, name, email, message, consent_given_at, created_at) values
  ('MHC-OLD', 'complaint', 'Old', 'old@example.test', 'Received more than 24 months ago.', now() - interval '25 months', now() - interval '25 months'),
  ('MHC-KEPT', 'complaint', 'Kept', 'kept@example.test', 'Received one day short of 24 months ago.', now() - interval '24 months' + interval '1 day', now() - interval '24 months' + interval '1 day');
create temp table cleaned as select * from public.apply_audit_retention();
select check_that(
  (select r.rows_deleted from cleaned r where r.source = 'consumer_complaints') = 1
  and not exists (select 1 from public.consumer_complaints where reference = 'MHC-OLD')
  and exists (select 1 from public.consumer_complaints where reference = 'MHC-KEPT')
  and (select count(*) from public.consumer_complaints) = 5,
  'the shared clean-up deletes a complaint after 24 months and nothing younger');

do $$ begin raise notice 'ALL PASSED'; end $$;
