-- Scenarios for the complaints table and its admin list (migration
-- 20261231130000) and for the newsletter's confirmation step (migration
-- 20261231131000). Raises on the first wrong answer.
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

-- ── 4b. An admin erases one complaint ──────────────────────────────────────
insert into public.consumer_complaints (id, reference, category, name, email, order_ref, message, consent_given_at) values
  ('00000000-0000-0000-0000-0000000000e1', 'MHC-ERASE-1', 'data_protection', 'Zoe Quill-Hart', 'zoe@example.test', 'ORD-9',
   'Please erase this. I have a rare condition.', now()),
  ('00000000-0000-0000-0000-0000000000e2', 'MHC-ERASE-2', 'complaint', '李', 'li@example.test', null, 'Another person, twenty characters.', now());
create temp table before_erase as
  select (select count(*) from public.consumer_complaints) as complaints,
         (select count(*) from public.admin_activity_log) as logged;
create function pg_temp.erase(p_id text, p_reason text) returns text language sql as $$
  select format('select public.admin_erase_complaint(%L, %L)', p_id, p_reason) $$;
\set one '00000000-0000-0000-0000-0000000000e1'
\set why 'The person asked us to erase it by email.'

set role anon;
select check_that(refused(pg_temp.erase(:'one', :'why')), 'a visitor cannot call the erase function');
set role service_role;
select check_that(refused(pg_temp.erase(:'one', :'why')), 'the functions'' role cannot erase a complaint');
set role authenticated;
select as_user(null, null);
select check_that(refused(pg_temp.erase(:'one', :'why')), 'erase: a signed-out caller is refused');
select as_user('member', 'aal2');
select check_that(refused(pg_temp.erase(:'one', :'why')), 'erase: a member who is not an admin is refused');
select as_user('admin', 'aal1');
select check_that(refused(pg_temp.erase(:'one', :'why')), 'erase: an admin without two-step sign-in is refused');
select as_user('admin', 'aal2');
select check_that(
  breaks(pg_temp.erase(:'one', 'too short'), '22023')
  and breaks(pg_temp.erase(:'one', '  a              b  '), '22023')
  and breaks(pg_temp.erase(:'one', repeat('x', 501)), '22023')
  and breaks('select public.admin_erase_complaint(''00000000-0000-0000-0000-0000000000e1'', null)', '22023'),
  'a reason under 10 or over 500 characters is refused, padding not counted');
select check_that(
  breaks(pg_temp.erase(:'one', 'Asked by ZOE@example.test today'), '22023')
  and breaks(pg_temp.erase(:'one', 'Asked by zoe on the phone'), '22023')
  and breaks(pg_temp.erase(:'one', 'Mrs Hart wrote to support'), '22023')
  and breaks(pg_temp.erase(:'one', 'Erase mhc-erase-1 as asked'), '22023'),
  'a reason that names the person is refused');
reset role;
select check_that(
  (select complaints from before_erase) = (select count(*) from public.consumer_complaints)
  and (select logged from before_erase) = (select count(*) from public.admin_activity_log),
  'a refused erase deletes nothing and logs nothing');

set role authenticated;
select check_that(
  public.admin_erase_complaint(:'one', :'why') = jsonb_build_object('erased', true, 'id', :'one'),
  'an admin with two-step sign-in erases it');
select check_that(breaks(pg_temp.erase(:'one', :'why'), 'P0002'), 'a second call answers not found');
select check_that(breaks('select public.admin_erase_complaint(null, ''ten characters'')', 'P0002'), 'no id erases nothing');
reset role;
select check_that(
  not exists (select 1 from public.consumer_complaints where id = :'one')
  and exists (select 1 from public.consumer_complaints where reference = 'MHC-ERASE-2')
  and (select count(*) from public.consumer_complaints) = (select complaints - 1 from before_erase),
  'that row is gone and every other stays');
select check_that(
  (select count(*) from public.admin_activity_log) = (select logged + 1 from before_erase)
  and (select l.admin_user_id = '00000000-0000-0000-0000-000000000001' and l.resource_id = :'one'
        and l.new_value = jsonb_build_object('reason', :'why') and l.success and l.old_value is null
        and row_to_json(l)::text !~* 'zoe|quill|hart|ord-9|rare condition|mhc-erase'
      from public.admin_activity_log l where l.action = 'complaint_erased'),
  'the change log holds the id, the reason and the admin, and nothing about the person');
-- A short name cannot make every reason impossible.
set role authenticated;
select check_that(
  (public.admin_erase_complaint('00000000-0000-0000-0000-0000000000e2', 'Asked for in writing') ->> 'erased')::boolean,
  'a person with a one-character name can be erased too');
reset role;

-- ── 5. Newsletter: the people already subscribed ───────────────────────────
select check_that(
  (select count(*) = 2 and bool_and(n.status = 'active' and n.confirm_token_hash is null
      and n.confirm_expires_at is null and n.confirmed_at is null and n.consent_ip is not null
      and n.confirm_requests_count = 0 and n.confirm_requests_since is null)
     and count(distinct n.unsubscribe_token) = 2
     from public.newsletter_subscribers n),
  'the two people already subscribed stay active, each with their own unsubscribe token');
-- Running the migration again changes nothing for them.
create temp table tokens_before as select email, unsubscribe_token from public.newsletter_subscribers;
\set file `ls supabase/migrations/*_newsletter_double_opt_in.sql`
\i :file
select check_that(
  (select count(*) = 2 from public.newsletter_subscribers n
     join tokens_before b on b.email = n.email and b.unsubscribe_token = n.unsubscribe_token),
  'a second run of the migration keeps every unsubscribe token');
select check_that(
  (select column_default from information_schema.columns
    where table_schema = 'public' and table_name = 'newsletter_subscribers' and column_name = 'status') like '%pending%'
  and breaks($$insert into public.newsletter_subscribers (email, status) values ('vip@example.test', 'vip')$$, '23514')
  and breaks($$insert into public.newsletter_subscribers (email, confirm_token_hash) values ('half@example.test', repeat('a', 64))$$, '23514'),
  'a row is pending unless it says otherwise, and only the three statuses and a whole token are accepted');

-- ── 6. Newsletter: who may run the four steps ─────────────────────────────
set role anon;
select check_that(
  refused($$select public.newsletter_request_confirmation('x@example.test', 'footer', repeat('a', 64), now() + interval '7 days')$$)
  and refused($$select public.newsletter_restore_confirmation(repeat('a', 64), null, null)$$)
  and refused($$select public.newsletter_confirm(repeat('a', 64), null, null)$$)
  and refused($$select public.newsletter_unsubscribe(gen_random_uuid())$$)
  and refused('select count(*) from public.newsletter_subscribers'),
  'a visitor can run none of the four steps and cannot read the list');
reset role;
set role authenticated;
select as_user('member', 'aal2');
select check_that(
  refused($$select public.newsletter_request_confirmation('x@example.test', 'footer', repeat('a', 64), now() + interval '7 days')$$)
  and refused($$select public.newsletter_restore_confirmation(repeat('a', 64), null, null)$$)
  and refused($$select public.newsletter_confirm(repeat('a', 64), null, null)$$)
  and refused($$select public.newsletter_unsubscribe(gen_random_uuid())$$),
  'a signed-in member can run none of the four steps');
reset role;

-- ── 7. Newsletter: sign up, confirm, unsubscribe, sign up again ────────────
set role service_role;
create temp table steps (step text primary key, token uuid, ok boolean);
grant all on steps to public;

-- A new address is stored pending, lower case, and is not a subscriber yet.
insert into steps (step, token)
select 'new', (public.newsletter_request_confirmation('  New.Person@Example.test ', repeat('s', 80), repeat('1', 64), now() + interval '7 days')).unsubscribe;
select check_that(
  (select n.status = 'pending' and n.confirm_token_hash = repeat('1', 64) and n.confirm_expires_at > now() + interval '6 days'
      and n.confirmed_at is null and n.consent_ip is null and n.source = repeat('s', 64)
      and n.unsubscribe_token = (select token from steps where step = 'new')
     from public.newsletter_subscribers n where n.email = 'new.person@example.test'),
  'a sign-up is stored pending with the hash of its token, and holds no address until it is confirmed');
select check_that(
  (select count(*) from public.newsletter_subscribers where status = 'active') = 2,
  'a pending address is not counted as a subscriber');

-- Only the newest link works.
insert into steps (step, token)
select 'again', (public.newsletter_request_confirmation('new.person@example.test', null, repeat('2', 64), now() + interval '7 days')).unsubscribe;
select check_that(
  (select token from steps where step = 'again') = (select token from steps where step = 'new')
  and (select count(*) from public.newsletter_subscribers where email = 'new.person@example.test') = 1,
  'a second sign-up is the same row and the same unsubscribe link');
insert into steps (step, ok) select 'old link', public.newsletter_confirm(repeat('1', 64), '203.0.113.9', 'Browser/9');
insert into steps (step, ok) select 'unknown link', public.newsletter_confirm(repeat('f', 64), '203.0.113.9', 'Browser/9');
select check_that(
  (select not ok from steps where step = 'old link') and (select not ok from steps where step = 'unknown link')
  and (select status = 'pending' from public.newsletter_subscribers where email = 'new.person@example.test'),
  'an older or unknown link confirms nothing');

insert into steps (step, ok) select 'confirm', public.newsletter_confirm(repeat('2', 64), '203.0.113.9', repeat('u', 600));
select check_that(
  (select ok from steps where step = 'confirm')
  and (select n.status = 'active' and n.confirmed_at is not null and n.confirm_token_hash is null and n.confirm_expires_at is null
      and n.consent_ip = '203.0.113.9' and char_length(n.consent_user_agent) = 512 and n.unsubscribed_at is null
     from public.newsletter_subscribers n where n.email = 'new.person@example.test'),
  'the newest link makes the address active and records where the consent came from');
insert into steps (step, ok) select 'confirm twice', public.newsletter_confirm(repeat('2', 64), '203.0.113.9', 'Browser/9');
select check_that((select not ok from steps where step = 'confirm twice'), 'a link works once');

-- A link that has run out confirms nothing.
select public.newsletter_request_confirmation('late@example.test', 'footer', repeat('3', 64), now() + interval '7 days');
reset role;
update public.newsletter_subscribers set confirm_expires_at = now() - interval '1 second' where email = 'late@example.test';
set role service_role;
insert into steps (step, ok) select 'late', public.newsletter_confirm(repeat('3', 64), null, null);
select check_that(
  (select not ok from steps where step = 'late')
  and (select status = 'pending' and confirmed_at is null from public.newsletter_subscribers where email = 'late@example.test'),
  'a link that has run out confirms nothing');

-- Someone already active who signs up again stays active, whatever they do next.
insert into steps (step, token)
select 'active again', (public.newsletter_request_confirmation('first@example.test', 'footer', repeat('4', 64), now() + interval '7 days')).unsubscribe;
select check_that(
  (select n.status = 'active' and n.confirm_token_hash = repeat('4', 64) and n.subscribed_at = '2026-04-20 10:00+00'
      and n.consent_ip = '203.0.113.1'
     from public.newsletter_subscribers n where n.email = 'first@example.test'),
  'a sign-up for an active address changes neither its status nor its consent record');
insert into steps (step, ok) select 'active confirms', public.newsletter_confirm(repeat('4', 64), '203.0.113.8', 'Browser/8');
select check_that(
  (select ok from steps where step = 'active confirms')
  and (select n.status = 'active' and n.subscribed_at = '2026-04-20 10:00+00' and n.confirmed_at is not null
     from public.newsletter_subscribers n where n.email = 'first@example.test'),
  'an active address that confirms keeps the day it first subscribed');

-- Unsubscribing: for good, and an older confirmation link cannot undo it.
select public.newsletter_request_confirmation('second@example.test', 'footer', repeat('5', 64), now() + interval '7 days');
insert into steps (step, ok)
select 'unsubscribe', public.newsletter_unsubscribe((select unsubscribe_token from public.newsletter_subscribers where email = 'second@example.test'));
create temp table left_at as select unsubscribed_at from public.newsletter_subscribers where email = 'second@example.test';
insert into steps (step, ok) select 'undo by old link', public.newsletter_confirm(repeat('5', 64), null, null);
insert into steps (step, ok)
select 'unsubscribe twice', public.newsletter_unsubscribe((select unsubscribe_token from public.newsletter_subscribers where email = 'second@example.test'));
insert into steps (step, ok) select 'unknown unsubscribe', public.newsletter_unsubscribe('00000000-0000-4000-8000-000000000000');
select check_that(
  (select ok from steps where step = 'unsubscribe') and (select not ok from steps where step = 'undo by old link')
  and (select ok from steps where step = 'unsubscribe twice') and (select not ok from steps where step = 'unknown unsubscribe')
  and (select n.status = 'unsubscribed' and n.confirm_token_hash is null and n.unsubscribed_at = (select unsubscribed_at from left_at)
     from public.newsletter_subscribers n where n.email = 'second@example.test'),
  'the unsubscribe link works at once, a second press changes nothing, and an older confirmation link cannot undo it');

-- Signing up again after unsubscribing: nothing changes until the mailbox confirms.
select public.newsletter_request_confirmation('second@example.test', 'footer', repeat('6', 64), now() + interval '7 days');
select check_that(
  (select n.status = 'unsubscribed' and n.unsubscribed_at is not null and n.confirm_token_hash = repeat('6', 64)
     from public.newsletter_subscribers n where n.email = 'second@example.test'),
  'a sign-up after unsubscribing leaves the opt-out in force');
insert into steps (step, ok) select 'back', public.newsletter_confirm(repeat('6', 64), '203.0.113.7', 'Browser/7');
select check_that(
  (select ok from steps where step = 'back')
  and (select n.status = 'active' and n.unsubscribed_at is null and n.subscribed_at > '2026-05-19 10:00+00' and n.consent_ip = '203.0.113.7'
     from public.newsletter_subscribers n where n.email = 'second@example.test'),
  'confirming from the mailbox subscribes them again, from that day');

select check_that(
  breaks($$select public.newsletter_request_confirmation('not-an-address', 'footer', repeat('a', 64), now() + interval '7 days')$$, '22023')
  and breaks($$select public.newsletter_request_confirmation(null, 'footer', repeat('a', 64), now() + interval '7 days')$$, '22023')
  and breaks($$select public.newsletter_request_confirmation('a@example.test', 'footer', 'short', now() + interval '7 days')$$, '22023')
  and breaks($$select public.newsletter_request_confirmation('a@example.test', 'footer', repeat('a', 64), now() - interval '1 minute')$$, '22023')
  and not exists (select 1 from public.newsletter_subscribers where email in ('a@example.test', 'not-an-address')),
  'a bad address, token or end time is refused before anything is stored');
select check_that(
  breaks($$select public.newsletter_request_confirmation('b@example.test', 'footer', repeat('4', 64), now() + interval '7 days');
           select public.newsletter_request_confirmation('c@example.test', 'footer', repeat('4', 64), now() + interval '7 days')$$, '23505'),
  'two addresses never hold the same token');

-- ── 8. Newsletter: five sign-ups a day for one address, whoever asks ───────
-- Each sign-up sends one email to the address named, so this is the most
-- confirmation emails a mailbox can get in a day.
create temp table capped (n integer primary key, token uuid);
grant all on capped to public;
insert into capped
select g, (select r.unsubscribe from public.newsletter_request_confirmation(
  'capped@example.test', 'footer', lpad(to_hex(g), 64, 'c'), now() + interval '7 days') r)
from generate_series(1, 6) g;
select check_that(
  (select count(distinct token) = 1 and count(token) = 5 from capped where n <= 5)
  and (select token is null from capped where n = 6),
  'the sixth sign-up naming one address in 24 hours is refused');
select check_that(
  (select n.confirm_requests_count = 5 and n.confirm_token_hash = lpad(to_hex(5), 64, 'c')
      and n.confirm_requests_since > now() - interval '1 minute' and n.status = 'pending'
     from public.newsletter_subscribers n where n.email = 'capped@example.test'),
  'a refused sign-up changes nothing, so the newest link still works');
insert into steps (step, ok) select 'capped confirms', public.newsletter_confirm(lpad(to_hex(5), 64, 'c'), null, null);
insert into capped
select 7, (select r.unsubscribe from public.newsletter_request_confirmation(
  'capped@example.test', 'footer', lpad(to_hex(7), 64, 'c'), now() + interval '7 days') r);
select check_that(
  (select ok from steps where step = 'capped confirms')
  and (select token is null from capped where n = 7)
  and (select n.status = 'active' and n.confirm_token_hash is null
     from public.newsletter_subscribers n where n.email = 'capped@example.test'),
  'the limit is the same for an address that is already subscribed');
-- A day later the count starts again.
reset role;
update public.newsletter_subscribers
   set confirm_requests_since = now() - interval '24 hours 1 second'
 where email = 'capped@example.test';
set role service_role;
insert into capped
select 8, (select r.unsubscribe from public.newsletter_request_confirmation(
  'capped@example.test', 'footer', lpad(to_hex(8), 64, 'c'), now() + interval '7 days') r);
select check_that(
  (select token = (select token from capped where n = 1) from capped where n = 8)
  and (select n.confirm_requests_count = 1 and n.confirm_requests_since > now() - interval '1 minute'
      and n.confirm_token_hash = lpad(to_hex(8), 64, 'c') and n.status = 'active'
     from public.newsletter_subscribers n where n.email = 'capped@example.test'),
  'after 24 hours the address can be named again');
-- Someone who subscribed before the confirmation step started from nothing
-- and has signed up once above.
select check_that(
  (select n.confirm_requests_count = 1 and n.confirm_requests_since > now() - interval '1 minute'
     from public.newsletter_subscribers n where n.email = 'first@example.test'),
  'an address from before the confirmation step is counted from its first new sign-up');
reset role;

-- ── 9. Newsletter: a refused email puts the link it replaced back ──────────
-- Each case is one address. ask() is a sign-up, refuse() what the function
-- calls when that sign-up's email was refused, press() the link in an email.
create temp table asked (hash text primary key, email text, was text, ends timestamptz);
grant all on asked to public;
create function pg_temp.h(p text) returns text language sql immutable as $$ select encode(sha256(p::bytea), 'hex') $$;
create function pg_temp.ask(p_who text, p_link text) returns boolean language sql as $$
  insert into asked select pg_temp.h(p_who || p_link), p_who || '@example.test', r.replaced_hash, r.replaced_end
  from public.newsletter_request_confirmation(p_who || '@example.test', 'footer', pg_temp.h(p_who || p_link), now() + interval '7 days') r
  returning true $$;
create function pg_temp.refuse(p_who text, p_link text) returns boolean language sql as $$
  select public.newsletter_restore_confirmation(a.hash, a.was, a.ends) from asked a where a.hash = pg_temp.h(p_who || p_link) $$;
create function pg_temp.press(p_who text, p_link text) returns boolean language sql as $$
  select public.newsletter_confirm(pg_temp.h(p_who || p_link), null, null) $$;
create function pg_temp.works(p_who text) returns text language sql as $$
  select coalesce((select l from unnest(array['A', 'B', 'C', 'D']) l
    where n.confirm_token_hash = pg_temp.h(p_who || l) and n.confirm_expires_at > now()), 'none')
  from public.newsletter_subscribers n where n.email = p_who || '@example.test' $$;
set role service_role;

select pg_temp.ask('refused', 'A'), pg_temp.ask('refused', 'B');
select check_that(pg_temp.refuse('refused', 'B') and pg_temp.works('refused') = 'A', 'the second email was refused: the first link works again');
select check_that(not pg_temp.press('refused', 'B') and pg_temp.press('refused', 'A'), 'and pressing it confirms, the link nobody got does not');
select check_that((select status = 'active' and confirm_token_hash is null and previous_confirm_token_hash is null
  from public.newsletter_subscribers where email = 'refused@example.test'), 'once confirmed neither link is kept');
select check_that(not pg_temp.refuse('refused', 'B') and pg_temp.works('refused') = 'none', 'a late restore cannot bring a used link back');

select pg_temp.ask('accepted', 'A'), pg_temp.ask('accepted', 'B');
select check_that(not pg_temp.press('accepted', 'A') and pg_temp.press('accepted', 'B'), 'the second email was accepted: the first link is dead, the second works');

select pg_temp.ask('twice', 'A'), pg_temp.ask('twice', 'B');
select pg_temp.refuse('twice', 'B');
select check_that(not pg_temp.refuse('twice', 'B') and pg_temp.works('twice') = 'A', 'the same refusal told twice changes nothing more');
select pg_temp.ask('twice', 'C');
select check_that(pg_temp.refuse('twice', 'C') and pg_temp.works('twice') = 'A', 'refused twice in a row: the first link still works');

select pg_temp.ask('alone', 'A');
select check_that(not pg_temp.refuse('alone', 'A'), 'a refused first sign-up has nothing to put back');
select check_that((select status = 'pending' and confirm_expires_at is not null
  from public.newsletter_subscribers where email = 'alone@example.test'), 'and the pending row keeps an end, so it is deleted in time');
select check_that(not public.newsletter_restore_confirmation(repeat('9', 64), repeat('8', 64), now() + interval '1 day')
  and not public.newsletter_restore_confirmation(null, null, null)
  and not exists (select 1 from public.newsletter_subscribers where confirm_token_hash = repeat('8', 64)),
  'a restore for a link no address holds does nothing');

-- The replaced link never outlives its own end.
select pg_temp.ask('ended', 'A'), pg_temp.ask('ended', 'B');
reset role;
update public.newsletter_subscribers set previous_confirm_expires_at = now() - interval '1 second' where email = 'ended@example.test';
update asked set ends = now() - interval '1 second' where hash = pg_temp.h('endedB');
create temp table kept_end as select confirm_expires_at as e from public.newsletter_subscribers where email = 'refused@example.test';
set role service_role;
select check_that(not pg_temp.refuse('ended', 'B') and not pg_temp.press('ended', 'A'), 'a replaced link past its own end does not come back');
select pg_temp.ask('own-end', 'A');
reset role;
update public.newsletter_subscribers set confirm_expires_at = now() + interval '1 hour' where email = 'own-end@example.test';
set role service_role;
select pg_temp.ask('own-end', 'B'), pg_temp.refuse('own-end', 'B');
select check_that((select confirm_expires_at < now() + interval '61 minutes' from public.newsletter_subscribers where email = 'own-end@example.test')
  and pg_temp.works('own-end') = 'A', 'a link that comes back keeps the end it had');
reset role;
update public.newsletter_subscribers set confirm_expires_at = now() - interval '1 second' where email = 'own-end@example.test';
set role service_role;
select pg_temp.ask('own-end', 'C');
select check_that((select previous_confirm_token_hash is null from public.newsletter_subscribers where email = 'own-end@example.test'),
  'a link that had run out is not kept');

-- A third sign-up keeps the second link and drops the first.
select pg_temp.ask('third', 'A'), pg_temp.ask('third', 'B'), pg_temp.ask('third', 'C');
select check_that(pg_temp.refuse('third', 'C') and pg_temp.works('third') = 'B' and not pg_temp.press('third', 'A'),
  'third sign-up refused after an accepted second: the second works, the first stays dead');

-- Two sign-ups at once, both sending. Every outcome, in both orders.
select pg_temp.ask('both-1', 'A'), pg_temp.ask('both-1', 'B'), pg_temp.ask('both-1', 'C');
select pg_temp.refuse('both-1', 'B'); select pg_temp.refuse('both-1', 'C');
select pg_temp.ask('both-2', 'A'), pg_temp.ask('both-2', 'B'), pg_temp.ask('both-2', 'C');
select pg_temp.refuse('both-2', 'C'); select pg_temp.refuse('both-2', 'B');
select pg_temp.ask('one', 'A'), pg_temp.ask('one', 'B'), pg_temp.ask('one', 'C');
select pg_temp.refuse('one', 'B');
select check_that(pg_temp.works('both-1') = 'A' and pg_temp.works('both-2') = 'A',
  'two at once, both refused in either order: the link from before works');
select check_that(pg_temp.works('one') = 'C', 'two at once, the later accepted: only the later works');

-- An opt-out holds whatever arrives late.
select pg_temp.ask('left', 'A'), pg_temp.ask('left', 'B');
select public.newsletter_unsubscribe((select unsubscribe_token from public.newsletter_subscribers where email = 'left@example.test'));
select check_that(not pg_temp.refuse('left', 'B') and not pg_temp.press('left', 'A')
  and (select status = 'unsubscribed' from public.newsletter_subscribers where email = 'left@example.test'),
  'a restore after unsubscribing brings no link back');
select check_that((select bool_and(status in ('pending', 'active', 'unsubscribed')
    and (status <> 'pending' or (consent_ip is null and consent_user_agent is null))) from public.newsletter_subscribers),
  'no pending row holds the visitor''s address or browser');
reset role;

do $$ begin raise notice 'ALL PASSED'; end $$;
