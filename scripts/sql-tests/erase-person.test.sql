-- Scenarios for admin_person_data() and admin_erase_person(). Raises on the
-- first wrong answer. Every name, address and id here is made up.
create function public.check_that(p_ok boolean, p_label text) returns void
language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception 'FAIL %', p_label; end if;
  raise notice 'ok: %', p_label;
end $$;
create function public.breaks(p_sql text, p_state text) returns boolean
language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when others then
  return sqlstate = p_state;
end $$;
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
-- Rows of a table that name the person, whatever column holds them.
create function public.rows_naming(p_table regclass, p_words text) returns bigint
language plpgsql as $$
declare n bigint;
begin
  execute format('select count(*) from %s t where to_jsonb(t)::text ~* %L', p_table, p_words) into n;
  return n;
end $$;

\set admin '00000000-0000-0000-0000-000000000001'
\set member '00000000-0000-0000-0000-00000000aaaa'
\set other '00000000-0000-0000-0000-00000000bbbb'
\set tab '5e551011-0000-4000-8000-00000000cccc'
\set othertab '5e551011-0000-4000-8000-00000000dddd'
\set why 'The person asked for this in writing.'

insert into auth.users (id, email) values
  (:'admin', 'Boss@example.test'), (:'member', 'Kingfisher@Example.test'), (:'other', 'other@example.test');
insert into public.user_roles values (:'admin', 'admin'), (:'member', 'user'), (:'other', 'user');
update auth.users set raw_user_meta_data = '{"first_name": "Peregrine"}' where id = :'member';
insert into public.security_alert_recipients (email) values ('boss@example.test');

-- The same rows for the person and for somebody else, in every table.
do $$
declare p record;
begin
  for p in select * from (values
      ('00000000-0000-0000-0000-00000000aaaa'::uuid, ' KingFisher@example.test ', 'Zoe Quill-Hart', '5e551011-0000-4000-8000-00000000cccc'),
      ('00000000-0000-0000-0000-00000000bbbb'::uuid, 'other@example.test', 'Ann Other', '5e551011-0000-4000-8000-00000000dddd')
    ) v (id, email, name, tab) loop
    insert into public.consumer_complaints (reference, name, email) values ('MHC-' || left(p.tab, 4) || right(p.tab, 4), p.name, p.email), ('MHC-2-' || right(p.tab, 4), p.name, p.email);
    insert into public.newsletter_subscribers (email, status, consent_ip, consent_user_agent) values (lower(btrim(p.email)), 'unsubscribed', '203.0.113.9', 'Browser');
    insert into public.landing_signups (first_name, email, consent_ip) values (split_part(p.name, ' ', 1), p.email, '203.0.113.9');
    insert into public.funnel_events (session_id, user_id) values (p.tab, null), ('signed-in-session-1', p.id);
    insert into public.user_events (session_id, anonymous_id) values ('x', p.tab);
    insert into public.user_events (session_id, user_id) values ('x', p.id);
    insert into public.user_sessions (session_id, user_id) values (p.tab, null), ('x', p.id);
    insert into public.revenue_events (session_id, user_id, amount) values (p.tab, null, 5), (null, p.id, 7);
    insert into public.ai_operation_logs (session_id, user_id) values (p.tab, null), (null, p.id);
    insert into public.recommendation_history (user_id) values (p.id::text);
    insert into public.orders (user_id) values (p.id);
    insert into public.fhir_export_jobs (user_id) values (p.id);
    insert into public.organisation_members (user_id) values (p.id);
    insert into public.notification_events (user_id) values (p.id);
    insert into public.notification_channel_preferences (user_id) values (p.id);
    insert into public.user_profiles (user_id, first_name) values (p.id, p.name);
    insert into public.audit_logs (action, table_name, new_data) values ('INSERT', 'user_profiles', jsonb_build_object('user_id', p.id, 'first_name', p.name)),
      -- Copies of a result and of a note, which other triggers of ours made.
      ('INSERT', 'uploaded_test_results', jsonb_build_object('user_id', p.id, 'notes', p.name)),
      ('INSERT', 'health_insights', jsonb_build_object('target_user_id', p.id, 'title', p.name));
    insert into public.audit_logs (action, table_name, old_data) values ('UPDATE', 'user_health_data', jsonb_build_object('user_id', p.id, 'value', p.name));
    insert into public.health_insights (user_id, created_by, title) values (p.id, p.id, 'own note');
    insert into auth.sessions (user_id) values (p.id);
    insert into auth.audit_log_entries (payload, ip_address) values
      (json_build_object('actor_id', p.id, 'actor_username', btrim(p.email)), '203.0.113.9'),
      (json_build_object('actor_id', '00000000-0000-0000-0000-000000000001', 'traits', json_build_object('user_id', p.id, 'user_email', btrim(p.email))), '');
    insert into storage.objects (bucket_id, name, owner_id) values
      ('test-results', p.id || '/report.pdf', p.id::text), ('test-results', p.id || '/second.pdf', null), ('provider-test-images', 'kit.png', p.id::text);
  end loop;
end $$;
-- The person once wrote a note in somebody else's record.
insert into public.health_insights (user_id, created_by, title) values (:'other', :'member', 'a note');
-- The person shared with someone, and someone shared with the person.
insert into public.data_sharing_grants (user_id, recipient_email) values
  (:'member', 'gp@example.test'), (:'other', 'kingfisher@example.test'), (:'other', 'gp@example.test');

-- ── Who may ask ────────────────────────────────────────────────────────────
\set look 'select public.admin_person_data(''kingfisher@example.test'')'
\set erase 'select public.admin_erase_person(''kingfisher@example.test'', null, ''The person asked for this in writing.'')'
set role anon;
select check_that(breaks(:'look', '42501') and breaks(:'erase', '42501'), 'a visitor is refused');
set role service_role;
select check_that(breaks(:'look', '42501') and breaks(:'erase', '42501'), 'the functions'' role is refused');
set role authenticated;
select as_user('member', 'aal2');
select check_that(breaks(:'look', '42501') and breaks(:'erase', '42501'), 'a member is refused');
select as_user('admin', 'aal1');
select check_that(breaks(:'look', '42501') and breaks(:'erase', '42501'), 'an admin without two-step sign-in is refused');
select as_user('admin', 'aal2');
select check_that(breaks('select private.person_data(''kingfisher@example.test'', null, true)', '42501'),
  'nobody calls the shared part directly');

-- ── What it takes ──────────────────────────────────────────────────────────
select check_that(
  breaks('select public.admin_person_data(null, null)', '22023')
  and breaks('select public.admin_person_data(''  '', '''')', '22023')
  and breaks('select public.admin_person_data(''%'')', '22023')
  and breaks('select public.admin_person_data(''a@example.test, b@example.test'')', '22023')
  and breaks('select public.admin_person_data(null, ''x'')', '22023')
  and breaks('select public.admin_person_data(null, ''%%%%%%%%%%%%%%%%%%%%'')', '22023'),
  'no address, a part of one, two of them or a short id is refused');
select check_that(
  breaks('select public.admin_erase_person(''kingfisher@example.test'', null, ''short'')', '22023')
  and breaks('select public.admin_erase_person(''kingfisher@example.test'', null, null)', '22023')
  and breaks('select public.admin_erase_person(''kingfisher@example.test'', null, ''asked by someone@else.test'')', '22023')
  and breaks('select public.admin_erase_person(''kingfisher@example.test'', null, ''asked by Kingfisher today'')', '22023')
  and breaks('select public.admin_erase_person(''kingfisher@example.test'', null, ''Mrs Hart wrote to us'')', '22023')
  and breaks('select public.admin_erase_person(''kingfisher@example.test'', null, ''Peregrine wrote to us'')', '22023')
  and breaks(format('select public.admin_erase_person(null, %L, %L)', :'tab', 'the visit ' || :'tab'), '22023'),
  'a short reason, or one that names the person, is refused');
reset role;
select check_that((select count(*) = 0 from public.admin_activity_log), 'a refused call logs nothing');

-- ── Looking changes nothing ────────────────────────────────────────────────
create temp table looked (found jsonb);
grant all on looked to authenticated;
set role authenticated;
insert into looked select public.admin_person_data(' KINGFISHER@example.test ', :'tab');
reset role;
select check_that(
  (select found -> 'held' = '{"consumer_complaints": 2, "newsletter_subscribers": 1, "landing_signups": 1,
      "data_sharing_grants": 2, "funnel_events": 2, "user_events": 2, "user_sessions": 2, "ai_operation_logs": 2,
      "recommendation_history": 1, "orders": 1, "fhir_export_jobs": 1, "organisation_members": 1,
      "notification_events": 1, "notification_channel_preferences": 1, "revenue_events": 2, "audit_logs": 4, "sign_in_log": 2}'::jsonb
      and found ->> 'account' = 'member' and found -> 'alert_recipient' = 'false' from looked),
  'looking counts every table that holds the person');
select check_that(
  (select count(*) = 4 from public.consumer_complaints) and (select count(*) = 3 from auth.users)
  and (select count(*) = 0 from private.record_purge_queue), 'looking erases nothing');

-- ── Erasing ────────────────────────────────────────────────────────────────
create temp table erased (done jsonb);
grant all on erased to authenticated;
set role authenticated;
insert into erased select public.admin_erase_person('Kingfisher@example.test', :'tab', :'why');
reset role;
select check_that((select e.done = l.found from erased e, looked l), 'the erasure answers with the counts the look gave');
-- One check for each table: nothing names the person, and the other person's rows stay.
\set words 'kingfisher|quill|00000000aaaa|00000000cccc'
select check_that(rows_naming(t.store::regclass, :'words') = 0 and rows_naming(t.store::regclass, '.') = t.stay,
                  'erased from ' || t.store || ', and nobody else''s row')
from (values ('public.consumer_complaints', 2), ('public.newsletter_subscribers', 1), ('public.landing_signups', 1),
  ('public.data_sharing_grants', 1), ('public.funnel_events', 2), ('public.user_events', 2), ('public.user_sessions', 2),
  ('public.ai_operation_logs', 2), ('public.recommendation_history', 1), ('public.orders', 1), ('public.fhir_export_jobs', 1),
  ('public.organisation_members', 1), ('public.notification_events', 1), ('public.notification_channel_preferences', 1),
  ('public.user_profiles', 1), ('public.revenue_events', 4), ('public.audit_logs', 8), ('public.health_insights', 2),
  ('auth.users', 2), ('auth.sessions', 1), ('auth.audit_log_entries', 2)) t (store, stay);
select check_that((select sum(amount) = 24 and count(*) filter (where user_id is null and session_id is null) = 2 from public.revenue_events),
  'a commission keeps its amount and loses the ids');
select check_that((select new_data is null from public.audit_logs order by new_data nulls first limit 1)
  and (select count(*) = 4 from public.audit_logs where new_data is null and old_data is null)
  and (select count(*) = 4 from public.audit_logs where coalesce(new_data, old_data)::text like '%Ann Other%'),
  'the audit trail keeps that a row was made, without its copy, whatever table it came from');
select check_that((select created_by is null from public.health_insights where title = 'a note'),
  'a note the person wrote in somebody else''s record stays there, without the writer');
select check_that(
  (select array_agg(storage_path order by storage_path) = array[:'member' || '/report.pdf', :'member' || '/second.pdf']
     and bool_and(storage_bucket = 'test-results' and reason = 'erasure_request') from private.record_purge_queue),
  'each uploaded file is queued for deletion once, and no picture of ours');
select check_that(
  (select count(*) = 2 and bool_and(l.admin_user_id = :'admin' and l.success) and bool_and(to_jsonb(l)::text !~* ('example|' || :'words'))
   from public.admin_activity_log l)
  and (select new_value ->> 'reason' = :'why' and new_value -> 'held' = (select done -> 'held' from erased)
       from public.admin_activity_log where action = 'person_data_erased')
  and exists (select 1 from public.admin_activity_log where action = 'person_data_looked_up'),
  'the change log holds the counts, the reason and the admin, and nothing about the person');
set role authenticated;
select check_that(breaks(:'erase', 'P0002'), 'a second request finds nothing and says so');

-- ── One browser session, with no address ───────────────────────────────────
select check_that(
  public.admin_erase_person(null, :'othertab', :'why') -> 'held'
    = '{"funnel_events": 1, "user_events": 1, "user_sessions": 1, "ai_operation_logs": 1, "revenue_events": 1}'::jsonb,
  'a session id alone erases that visit');
reset role;
select check_that((select count(*) = 1 from public.funnel_events) and exists (select 1 from auth.users where id = :'other'),
  'and leaves the account and its other rows');

-- ── An administrator ───────────────────────────────────────────────────────
insert into public.newsletter_subscribers (email, status) values ('boss@example.test', 'active');
insert into public.funnel_events (session_id, user_id) values ('work', :'admin');
insert into public.user_roles values (:'other', 'moderator');
set role authenticated;
select check_that(
  public.admin_erase_person('boss@example.test', null, :'why')
    = '{"held": {"newsletter_subscribers": 1}, "account": "staff", "alert_recipient": true}'::jsonb
  and public.admin_person_data('other@example.test') ->> 'account' = 'staff',
  'an administrator''s or moderator''s account is never touched, and the answer says so');
reset role;
select check_that(exists (select 1 from auth.users where id = :'admin')
  and exists (select 1 from public.funnel_events where user_id = :'admin')
  and exists (select 1 from public.security_alert_recipients), 'the administrator can still sign in and be alerted');

-- ── An account that is gone already ────────────────────────────────────────
\set gone '00000000-0000-4000-8000-00000000eeee'
insert into public.audit_logs (action, table_name, new_data) values ('INSERT', 'user_profiles', jsonb_build_object('user_id', :'gone', 'first_name', 'Wren'));
-- Twice: one account's line names it as who acted, the other's as who was acted on.
\set gonetoo '00000000-0000-4000-8000-00000000ffff'
insert into public.orders (user_id) values (:'gone'), (:'gonetoo');
insert into storage.objects (bucket_id, name) values ('test-results', :'gone' || '/left.pdf');
insert into auth.audit_log_entries (payload) values
  (json_build_object('actor_id', :'gone', 'actor_username', 'Wren@example.test')),
  (json_build_object('actor_id', '00000000-0000-0000-0000-000000000000', 'actor_username', 'service_role',
                     'traits', json_build_object('user_id', :'gonetoo', 'user_email', 'wren@example.test'))),
  -- An administrator who once used the address: the line and the account stay.
  (json_build_object('actor_id', :'admin', 'actor_username', 'wren@example.test'));
set role authenticated;
select check_that(
  public.admin_erase_person('wren@example.test', null, :'why')
    = '{"held": {"orders": 2, "audit_logs": 1, "sign_in_log": 2}, "account": "none", "alert_recipient": false}'::jsonb,
  'what an account that is gone left behind is found by its address in the sign-in log');
reset role;
select check_that(rows_naming('public.audit_logs', 'wren|00000000eeee') = 0 and rows_naming('public.orders', '00000000(eeee|ffff)') = 0
  and rows_naming('auth.audit_log_entries', 'wren') = 1
  and exists (select 1 from private.record_purge_queue where storage_path = :'gone' || '/left.pdf')
  and exists (select 1 from auth.users where id = :'admin')
  and exists (select 1 from public.funnel_events where user_id = :'admin'),
  'it goes, its file is queued, and an administrator''s line and rows stay');

-- ── All or nothing ─────────────────────────────────────────────────────────
insert into auth.users (id, email) values (:'gone', 'heron@example.test');
insert into public.landing_signups (first_name, email) values ('Heron', 'heron@example.test');
insert into public.funnel_events (session_id, user_id) values ('left', :'gone');
create table public.blocks (user_id uuid references auth.users (id));
insert into public.blocks values (:'gone');
set role authenticated;
select check_that(breaks('select public.admin_erase_person(''heron@example.test'', null, ''The person asked for this in writing.'')', '23503'),
  'a row that refuses to let the account go stops the erasure');
reset role;
select check_that(exists (select 1 from public.landing_signups where email = 'heron@example.test')
  and exists (select 1 from public.funnel_events where user_id = :'gone')
  and exists (select 1 from auth.users where id = :'gone'), 'and then nothing at all was erased');
drop table public.blocks;
do $$ begin raise notice 'ALL PASSED'; end $$;
