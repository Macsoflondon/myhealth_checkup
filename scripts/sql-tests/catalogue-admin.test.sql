\set ON_ERROR_STOP 1
-- Scenario checks for migrations 20270102132532 to 20270102132535.

create function pg_temp.check(cond boolean, what text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FAIL: %', what; end if;
  raise notice 'ok: %', what;
end $$;
-- The message a statement fails with, or null when it works.
create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;
create function pg_temp.u(n int) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid
$$;

insert into auth.users values (pg_temp.u(900)), (pg_temp.u(901));
insert into public.user_roles values (pg_temp.u(900), 'admin'), (pg_temp.u(901), 'user');
create function pg_temp.sign_in(n int, aal text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'aal', aal)::text, false)
$$;

-- Biomarker list ------------------------------------------------------------
insert into public.provider_tests (id, provider_id, test_name, biomarkers_list, biomarker_count, updated_at) values
  (pg_temp.u(1), 'medical-diagnosis', 'Kidney Profile', '["Creatinine", "Magnesium", "Sodium"]', 3, '2026-12-29 00:16:00.123456+00'),
  (pg_temp.u(2), 'randox', 'Kidney', '["Urea"]', 1, '2026-12-29 00:16:00+00');
insert into public.scrape_runs (id, provider_id, metadata) values (pg_temp.u(50), 'medical-diagnosis', jsonb_build_object('review_items', jsonb_build_array(
  jsonb_build_object('kind', 'price', 'test_id', pg_temp.u(1)),
  -- Another test's list comes first: it is never the one used.
  jsonb_build_object('kind', 'biomarkers', 'test_id', pg_temp.u(4), 'provider', '["Zinc"]'::jsonb),
  jsonb_build_object('kind', 'biomarkers', 'test_id', pg_temp.u(1), 'provider', '["Creatinine", "Urea", "Malti"]'::jsonb),
  jsonb_build_object('kind', 'biomarkers', 'test_id', pg_temp.u(2), 'provider', '["Creatinine"]'::jsonb),
  jsonb_build_object('kind', 'biomarkers', 'test_id', pg_temp.u(3), 'provider', null))));
insert into public.scrape_runs (id, provider_id, metadata) values (pg_temp.u(51), 'medical-diagnosis', null);

\set apply 'select public.admin_apply_biomarker_list(pg_temp.u(50), pg_temp.u(1), ''2026-12-29 00:16:00.123456+00'')'
select pg_temp.sign_in(901, 'aal2');
select pg_temp.check(pg_temp.refusal(:'apply') like '42501%', 'a member cannot replace a list');
select pg_temp.sign_in(900, 'aal1');
select pg_temp.check(pg_temp.refusal(:'apply') like '42501%', 'an admin without two-step sign-in cannot replace a list');
select pg_temp.check(not has_function_privilege('anon', 'public.admin_apply_biomarker_list(uuid,uuid,timestamptz)', 'execute'), 'a visitor cannot call it');
select pg_temp.sign_in(900, 'aal2');
select pg_temp.check(public.admin_apply_biomarker_list(pg_temp.u(50), pg_temp.u(1), now()) ->> 'reason' = 'changed', 'a test that changed since it was read is left alone');
select pg_temp.check(public.admin_apply_biomarker_list(pg_temp.u(51), pg_temp.u(1), '2026-12-29 00:16:00.123456+00') ->> 'reason' = 'no_list', 'a run with no list for the test changes nothing');
select pg_temp.check(public.admin_apply_biomarker_list(pg_temp.u(50), pg_temp.u(2), '2026-12-29 00:16:00+00') ->> 'reason' = 'no_list', 'a run of another provider is never used');
select pg_temp.check(public.admin_apply_biomarker_list(pg_temp.u(50), pg_temp.u(99), now()) ->> 'reason' = 'not_listed', 'a test that is not listed is refused');
-- A log that cannot be written takes the change back with it.
alter table public.admin_activity_log add constraint no_logging check (action <> 'biomarker_list_applied');
select pg_temp.check(pg_temp.refusal(:'apply') like '23514%', 'a failed log row fails the whole call');
select pg_temp.check((select biomarkers_list ->> 1 = 'Magnesium' and biomarker_count = 3 from public.provider_tests where id = pg_temp.u(1)), 'and the old list is still there');
alter table public.admin_activity_log drop constraint no_logging;
-- The provider said "over 3" before. Its word does not belong to a count of names.
update public.provider_tests set biomarker_count_qualifier = 'over' where id = pg_temp.u(1);
select pg_temp.check((public.admin_apply_biomarker_list(pg_temp.u(50), pg_temp.u(1), '2026-12-29 00:16:00.123456+00') ->> 'biomarkers')::int = 2, 'the list the sync read is used, without its page label');
select pg_temp.check((select biomarkers_list = '["Creatinine", "Urea"]' and biomarker_count = 2 and biomarkers_not_stated = false from public.provider_tests where id = pg_temp.u(1)), 'the test holds the new list and its count');
select pg_temp.check((select biomarker_count_qualifier is null from public.provider_tests where id = pg_temp.u(1)), 'and no "over" or "up to" is left before a count of names');
select pg_temp.check((select count(*) = 1 and bool_and(admin_user_id = pg_temp.u(900) and success and old_value -> 'biomarkers_list' = '["Creatinine", "Magnesium", "Sodium"]' and old_value ->> 'biomarker_count_qualifier' = 'over' and new_value -> 'biomarkers_list' = '["Creatinine", "Urea"]') from public.admin_activity_log), 'the log keeps the old list and who changed it');

-- Promotion runs ------------------------------------------------------------
select public.begin_promotion_run() as run1 \gset
select pg_temp.check((select status = 'running' and trigger_source = 'promote-provider-tests' and completed_at is null from public.scrape_run_log where id = :'run1'), 'a run is recorded when it starts');
select pg_temp.check(public.begin_promotion_run() is null, 'a second run stands back');
update public.scrape_run_log set started_at = now() - interval '8 minutes';
select pg_temp.check(public.begin_promotion_run() is not null, 'a run that was cut off holds nothing back');
update public.scrape_run_log set status = 'completed';
insert into public.scrape_run_log (status, trigger_source) values ('running', 'url-verification');
select pg_temp.check(public.begin_promotion_run() is not null, 'a link check does not hold a promotion back');
delete from public.scrape_run_log;
select pg_temp.check(not has_function_privilege('authenticated', 'public.begin_promotion_run()', 'execute'), 'a browser cannot start a run row');
select pg_temp.check((select count(*) = 1 and bool_and(schedule = '35 */6 * * *' and command not like '%since%' and command like '%call_edge_with_service_role(%/promote-provider-tests%') from cron.job where jobname = 'promote-provider-tests-6h'), 'the job keeps its times and drops the unread argument');

-- Moving a test to another master -------------------------------------------
insert into public.tests_master (id, test_name, is_active) values
  (pg_temp.u(101), 'Iron Status', true), (pg_temp.u(102), 'Iron Profile', true),
  (pg_temp.u(103), 'Zebra', true), (pg_temp.u(104), 'Old Iron', false), (pg_temp.u(105), 'Iron Check', true);
insert into public.provider_tests (id, provider_id, test_name, is_active) values
  (pg_temp.u(11), 'randox', 'Iron Status', true), (pg_temp.u(12), 'medichecks', 'Iron Blood Test', true),
  (pg_temp.u(13), 'clinilabs', 'Iron Profile', true), (pg_temp.u(14), 'medichecks', 'Zebra', true),
  (pg_temp.u(15), 'randox', 'Iron Check', true), (pg_temp.u(16), 'lola-health', 'Gone', false);
insert into public.provider_test_mapping (test_master_id, provider_id, provider_test_id, provider_test_name, provider_test_uuid, current_price, collection_fee_type, collection_fee_amount, policy_source_url, availability_status) values
  (pg_temp.u(101), 'randox', 'rx', 'Iron Status', pg_temp.u(11), 45, 'fixed', 30, 'https://randox.example/fees', 'available'),
  (pg_temp.u(102), 'medichecks', 'mc', 'Iron Blood Test', pg_temp.u(12), 39, null, null, null, 'available'),
  (pg_temp.u(102), 'clinilabs', 'cl', 'Iron Profile', pg_temp.u(13), 50, null, null, null, 'available'),
  (pg_temp.u(102), 'randox', 'gone', 'An old link', null, 1, 'none', null, null, 'discontinued'),
  (pg_temp.u(103), 'medichecks', 'zz', 'Zebra', pg_temp.u(14), 10, null, null, null, 'available'),
  (pg_temp.u(105), 'randox', 'ic', 'Iron Check', pg_temp.u(15), 20, null, null, null, 'available'),
  (pg_temp.u(105), 'lola-health', 'lg', 'Gone', pg_temp.u(16), 20, null, null, null, 'available');

create function pg_temp.move(t int, f int, m int) returns text language sql as $$
  select pg_temp.refusal(format('select public.admin_set_test_master(%L, %L, %L)', pg_temp.u(t), pg_temp.u(f), pg_temp.u(m)))
$$;
-- The two kidney tests above have no master test. Gone is not listed.
select pg_temp.check(public.admin_test_mapper_counts() = '{"listed": 7, "alone": 3, "grouped": 2, "unlinked": 2}', 'the counts leave out tests that are not listed');
select pg_temp.sign_in(901, 'aal2');
select pg_temp.check(pg_temp.move(11, 101, 102) like '42501%' and pg_temp.refusal('select public.admin_test_mapper_counts()') like '42501%', 'a member can neither move a test nor read the counts');
select pg_temp.sign_in(900, 'aal1');
select pg_temp.check(pg_temp.move(11, 101, 102) like '42501%' and pg_temp.refusal('select public.admin_test_mapper_counts()') like '42501%', 'an admin without two-step sign-in can neither move a test nor read the counts');
select pg_temp.sign_in(900, 'aal2');
insert into public.provider_tests (id, provider_id, test_name, is_active) values (pg_temp.u(17), 'randox', 'Ended', true);
insert into public.provider_test_mapping (test_master_id, provider_id, provider_test_id, provider_test_name, provider_test_uuid, current_price, availability_status) values
  (pg_temp.u(103), 'randox', 'en', 'Ended', pg_temp.u(17), 5, 'discontinued');
select pg_temp.check(public.admin_test_mapper_counts() = '{"listed": 8, "alone": 3, "grouped": 2, "unlinked": 3}', 'a test whose only link has ended has no master test');
delete from public.provider_test_mapping where provider_test_uuid = pg_temp.u(17);
delete from public.provider_tests where id = pg_temp.u(17);
select public.begin_promotion_run() as run2 \gset
select pg_temp.check(pg_temp.move(11, 101, 102) like '22023 The promotion job%', 'nothing moves while the promotion job works');
update public.scrape_run_log set status = 'completed' where id = :'run2';
select pg_temp.check(pg_temp.move(11, 102, 101) like '22023 This test has moved%', 'a page that is out of date moves nothing');
select pg_temp.check(pg_temp.move(11, 101, 104) like '22023 That master%', 'a master test that is not in use is refused');
select pg_temp.check(pg_temp.move(14, 103, 102) like '22023 Another test from this provider%', 'a provider never has two tests on one master test');
select pg_temp.check(pg_temp.move(12, 102, 101) like '22023 This test shares%', 'a test that is not alone stays');
select pg_temp.check(pg_temp.move(14, 103, 105) is null, 'two tests that were each alone can be put together');
select pg_temp.check(pg_temp.move(14, 105, 103) is null, 'and put back');
select pg_temp.check(pg_temp.move(14, 103, 101) is null and pg_temp.move(11, 101, 102) like '22023 This test shares%', 'a second suggestion from the same page is refused when the first changed it');
select pg_temp.check(pg_temp.move(14, 101, 103) is null, 'the earlier master takes its test back with no other provider on it');
select pg_temp.check(pg_temp.move(16, 105, 102) like '22023 This test is no longer listed', 'a test that is not listed is refused');
delete from public.admin_activity_log;

alter table public.admin_activity_log add constraint no_logging check (action <> 'test_master_changed');
select pg_temp.check(pg_temp.move(11, 101, 102) like '23514%', 'a move that cannot be logged fails');
select pg_temp.check((select availability_status = 'available' from public.provider_test_mapping where test_master_id = pg_temp.u(101) and provider_id = 'randox')
  and (select availability_status = 'discontinued' and provider_test_id = 'gone' from public.provider_test_mapping where test_master_id = pg_temp.u(102) and provider_id = 'randox'), 'and neither link changed');
alter table public.admin_activity_log drop constraint no_logging;
-- The provider said "over 3" before. Its word does not belong to a count of names.
update public.provider_tests set biomarker_count_qualifier = 'over' where id = pg_temp.u(1);

select pg_temp.check(pg_temp.move(11, 101, 102) is null, 'an approved move is saved');
select pg_temp.check((select availability_status = 'available' and provider_test_uuid = pg_temp.u(11) and provider_test_id = 'rx' and confirmed_test_id = pg_temp.u(11)
  and current_price = 45 and collection_fee_type = 'fixed' and collection_fee_amount = 30 and policy_source_url = 'https://randox.example/fees'
  from public.provider_test_mapping where test_master_id = pg_temp.u(102) and provider_id = 'randox'), 'the new link holds every detail of the old one, over a link that had ended');
select pg_temp.check((select count(*) = 1 from public.provider_test_mapping where provider_test_uuid = pg_temp.u(11) and availability_status = 'available'), 'the test has one link in use');
select pg_temp.check((select count(*) = 1 and bool_and(old_value ->> 'master_test' = 'Iron Status' and new_value ->> 'master_test' = 'Iron Profile' and resource_name = 'Iron Status') from public.admin_activity_log), 'the change log names both master tests');
select pg_temp.check(public.admin_test_mapper_counts() = '{"listed": 7, "alone": 2, "grouped": 3, "unlinked": 2}', 'the counts follow');
select pg_temp.check(pg_temp.move(11, 102, 101) is null, 'the move can be put back');
select pg_temp.check((select count(*) = 1 and bool_and(test_master_id = pg_temp.u(101)) from public.provider_test_mapping where confirmed_test_id = pg_temp.u(11)), 'only the newest choice of an admin counts');

-- One unique index ----------------------------------------------------------
select pg_temp.check(to_regclass('public.uq_provider_test_mapping_provider_master') is null, 'the second unique index is gone');
insert into public.provider_test_mapping (provider_id, test_master_id, provider_test_id, provider_test_name)
  values ('randox', pg_temp.u(101), 'rx2', 'x') on conflict (provider_id, test_master_id) do update set provider_test_id = excluded.provider_test_id;
select pg_temp.check((select count(*) = 1 from public.provider_test_mapping where provider_id = 'randox' and test_master_id = pg_temp.u(101)), 'the promotion job''s upsert still finds the pair');
select pg_temp.check(to_regclass('public.idx_provider_tests_goodbody') is null and to_regclass('public.idx_provider_tests_provider_id') is not null, 'the index that repeats another is gone, the other stays');
\echo ALL PASSED
