\set ON_ERROR_STOP 1
-- Scenario checks for the category pages, rules and confirmed decisions (the two migrations
-- run-categories.sh replays). Run by run-categories.sh on a throwaway database, after both migrations have
-- run twice over the rows it seeds.

create function pg_temp.check(cond boolean, what text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FAIL: %', what; end if;
  raise notice 'ok: %', what;
end $$;
create function pg_temp.raises(stmt text, state text) returns boolean language plpgsql as $$
begin
  execute stmt;
  return false;
exception when others then
  return sqlstate = state;
end $$;
create function pg_temp.page(p_id uuid) returns text language sql as
  $$ select canonical_category || ' / ' || category from public.provider_tests where id = p_id $$;
create function pg_temp.open(p_id uuid) returns jsonb language sql as
  $$ select t from jsonb_array_elements(public.admin_category_review() -> 'tests') t where t ->> 'id' = p_id::text $$;

-- The rows seeded before the migrations.
select pg_temp.check(pg_temp.page('00000000-0000-4000-8000-000000000001') = 'general-health / General Health', 'a test on the wrong page moves to its confirmed page');
select pg_temp.check(pg_temp.page('00000000-0000-4000-8000-000000000002') = 'diabetes / Diabetes', 'a missing diabetes test reaches the diabetes page');
select pg_temp.check(pg_temp.page('00000000-0000-4000-8000-000000000003') = 'heart / Heart Health', 'a test already on its page stays, and its label is corrected');
select pg_temp.check((select canonical_category = 'heart' and category = 'Heart Health' and updated_at < now() - interval '1 hour' from provider_tests where id = '00000000-0000-4000-8000-000000000004'), 'an unlisted test is not touched');
select pg_temp.check((select count(*) = 3 and count(distinct provider_test_id) = 3 from product_change_log where change_type = 'category_changed' and changed_by = 'category review 29/12/2026'), 'each change leaves its old value once, however often the migration runs');
select pg_temp.check((select old_value = '{"category": "Single Marker", "canonical_category": "sexual-health"}' from product_change_log where provider_test_id = '00000000-0000-4000-8000-000000000001'), 'the old page and label are kept');
select pg_temp.check((select array_agg(c.slug) = array['general-health'] from category_test_mapping m join categories c on c.id = m.category_id where m.provider_test_id = '00000000-0000-4000-8000-000000000001' and m.source = 'crawl'), 'taxonomy links the words no longer give are removed');
select pg_temp.check(exists (select 1 from category_test_mapping m join categories c on c.id = m.category_id where m.provider_test_id = '00000000-0000-4000-8000-000000000001' and m.source = 'manual' and c.slug = 'antibody'), 'a hand-made taxonomy link is left alone');

-- The rule table.
select pg_temp.check((select count(*) = 0 from provider_section_category_map where provider_id = 'goodbody'), 'rules for a provider that does not exist are gone');
select pg_temp.check((select canonical_category = 'diabetes' and not needs_review from provider_section_category_map where provider_id = 'medichecks' and source_section = 'diabetes'), 'the diabetes rule points at the diabetes page');
select pg_temp.check((select canonical_category = 'allergy-testing' from provider_section_category_map where provider_id = 'medichecks' and source_section = 'allergy-testing'), 'the allergy rule points at a page that exists');
select pg_temp.check(pg_temp.raises($$insert into provider_section_category_map (provider_id, source_section, canonical_category) values ('medichecks', 'x', 'antibody')$$, '23503'), 'a rule cannot point at a category no page lists');
select pg_temp.check(pg_temp.raises($$insert into provider_section_category_map (provider_id, source_section, canonical_category) values ('goodbody', 'x', 'heart')$$, '23514'), 'a rule cannot name a provider that does not exist');
select pg_temp.check(pg_temp.raises($$insert into provider_section_category_map (provider_id, source_section, canonical_category) values ('medichecks', 'Heart Health', 'heart')$$, '23514'), 'a rule section must be a key the lookup can find');
select pg_temp.check(pg_temp.raises($$insert into test_category_decisions (provider_id, product_key, canonical_category, reason) values ('thriva', '/a', 'heart', 'test')$$, '23514'), 'a decision cannot name a provider that is not listed');
select pg_temp.check(pg_temp.raises($$insert into test_category_decisions (provider_id, product_key, canonical_category, reason) values ('medichecks', 'https://x/a', 'heart', 'test')$$, '23514'), 'a decision is keyed on the path of the product address');

-- Product addresses.
select pg_temp.check(provider_test_product_key('https://Randoxhealth.com/en-GB/product/clinic/Advanced-PSA-test/?a=1#b') = '/en-gb/product/clinic/advanced-psa-test', 'host, case, query, fragment and trailing slash do not matter');
select pg_temp.check(provider_test_product_key('https://x.com/') is null and provider_test_product_key('') is null and provider_test_product_key(null) is null and provider_test_product_key('not a url') is null, 'an address with no path has no key');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-9000-000000000001","aal":"aal2"}', false);
select pg_temp.check((admin_category_review() ->> 'open')::int = 0 and (admin_category_review() ->> 'checked')::int = 3, 'after the review nothing is waiting');

-- New tests, as each sync inserts them.
insert into provider_tests (id, provider_id, test_name, url, category) values
  ('00000000-0000-4000-8000-000000000011', 'london-health-company', 'Vitamin D Blood Test Kit (25-OH Test)', 'https://londonhealthcompany.co.uk/products/vitamin-d-blood-test-kit', 'Blood testing kit');
select pg_temp.check(pg_temp.page('00000000-0000-4000-8000-000000000011') = 'vitamins / Vitamins & Minerals', 'a test with a waiting decision is on its page the moment it is added');
select pg_temp.check((select source_section = 'blood-testing-kit' from provider_tests where id = '00000000-0000-4000-8000-000000000011'), 'the provider''s own product type is kept');
select pg_temp.check(pg_temp.open('00000000-0000-4000-8000-000000000011') is null, 'and needs no review');

insert into provider_tests (id, provider_id, test_name, url) values
  ('00000000-0000-4000-8000-000000000012', 'medichecks', 'Brand New Blood Test', 'https://www.medichecks.com/products/brand-new');
select pg_temp.check(pg_temp.page('00000000-0000-4000-8000-000000000012') = 'general-health / General Health', 'a new Medichecks test with no section is on general health');
select pg_temp.check(pg_temp.open('00000000-0000-4000-8000-000000000012') ->> 'decided_by' = 'none', 'and waits for an admin');

insert into provider_tests (id, provider_id, test_name, url, category) values
  ('00000000-0000-4000-8000-000000000013', 'randox', 'New Iron Test', 'https://randoxhealth.com/en-GB/product/home/new-iron', 'Iron & Anaemia');
select pg_temp.check(pg_temp.page('00000000-0000-4000-8000-000000000013') = 'vitamins / Vitamins & Minerals', 'a new test follows the rule for its section');
select pg_temp.check(pg_temp.open('00000000-0000-4000-8000-000000000013') ->> 'decided_by' = 'rule', 'a test placed by a rule still waits for an admin');

-- Two providers can use one path: a decision is for its own provider.
insert into test_category_decisions (provider_id, product_key, canonical_category, reason) values ('clinilabs', '/products/shared-path', 'heart', 'test');
insert into provider_tests (id, provider_id, test_name, url) values
  ('00000000-0000-4000-8000-000000000014', 'medichecks', 'Shared Path Test', 'https://www.medichecks.com/products/shared-path');
select pg_temp.check(pg_temp.page('00000000-0000-4000-8000-000000000014') = 'general-health / General Health', 'a decision for one provider does not place another provider''s test on the same path');
delete from provider_tests where id = '00000000-0000-4000-8000-000000000014';
delete from test_category_decisions where product_key = '/products/shared-path';
update provider_tests set test_name = 'Thyroid Check' where id = '00000000-0000-4000-8000-000000000004';
select pg_temp.check(not exists (select 1 from category_test_mapping where provider_test_id = '00000000-0000-4000-8000-000000000004' and source = 'crawl'), 'a test no longer listed gains no taxonomy link');

-- A sync run over confirmed tests.
update provider_tests set category = 'Single Marker', price = 41, canonical_category = 'sexual-health' where id = '00000000-0000-4000-8000-000000000001';
select pg_temp.check(pg_temp.page('00000000-0000-4000-8000-000000000001') = 'general-health / General Health', 'a sync cannot move or relabel a confirmed test');
select pg_temp.check((select count(*) = 1 from product_change_log where provider_test_id = '00000000-0000-4000-8000-000000000001'), 'and leaves no false change in the log');
update provider_tests set canonical_category = 'made-up' where id = '00000000-0000-4000-8000-000000000012';
select pg_temp.check(pg_temp.page('00000000-0000-4000-8000-000000000012') = 'general-health / General Health', 'an unknown category is not stored');
update provider_tests set url = 'https://www.medichecks.com/products/diabetes-hba1c-check' where id = '00000000-0000-4000-8000-000000000002';
select pg_temp.check(pg_temp.page('00000000-0000-4000-8000-000000000002') = 'diabetes / Diabetes' and pg_temp.open('00000000-0000-4000-8000-000000000002') is null, 'a confirmed page follows a product to its new address');
select pg_temp.check((select count(*) = 2 from test_category_decisions where provider_id = 'medichecks' and product_key in ('/products/diabetes-hba1c-blood-test-2', '/products/diabetes-hba1c-check')), 'the decision for the old address is kept');

-- Correcting a rule.
select pg_temp.check((admin_set_category_rule('randox', 'Iron & Anaemia', 'general-health') ->> 'tests_moved')::int = 1, 'saving a rule says how many tests it moves');
select pg_temp.check(pg_temp.page('00000000-0000-4000-8000-000000000013') = 'general-health / General Health', 'correcting a rule corrects the test it governs');
select pg_temp.check((select new_value ->> 'canonical_category' = 'general-health' and changed_by = '00000000-0000-4000-9000-000000000001' from product_change_log where provider_test_id = '00000000-0000-4000-8000-000000000013'), 'the log names the admin');
update provider_section_category_map set canonical_category = 'gut' where provider_id = 'clinilabs' and source_section = 'single-marker';
insert into provider_section_category_map (provider_id, source_section, canonical_category) values ('clinilabs', 'single-marker', 'gut') on conflict do nothing;
select pg_temp.check(pg_temp.page('00000000-0000-4000-8000-000000000001') = 'general-health / General Health', 'a rule never moves a confirmed test');
select pg_temp.check(pg_temp.raises($$select admin_set_category_rule('randox', 'x', 'antibody')$$, '22023') and pg_temp.raises($$select admin_set_category_rule('goodbody', 'x', 'heart')$$, '22023') and pg_temp.raises($$select admin_set_category_rule('randox', ' & ', 'heart')$$, '22023'), 'a rule with an unknown page, provider or no section is refused with a message');
delete from provider_section_category_map where provider_id = 'randox' and source_section = 'iron-anaemia';
select pg_temp.check(pg_temp.page('00000000-0000-4000-8000-000000000013') = 'general-health / General Health', 'removing a rule leaves its tests where they are');

-- Confirming tests.
create temp table answer as select admin_confirm_test_categories('[
  {"id":"00000000-0000-4000-8000-000000000013","from":"general-health","to":"vitamins"},
  {"id":"00000000-0000-4000-8000-000000000012","from":"heart","to":"diabetes"},
  {"id":"00000000-0000-4000-8000-000000000011","from":"vitamins","to":"antibody"},
  {"id":"00000000-0000-4000-8000-000000000004","from":"heart","to":"gut"},
  {"id":"00000000-0000-4000-8000-00000000ffff","from":"heart","to":"gut"}]') as a;
select pg_temp.check((select (a ->> 'confirmed')::int = 1 and (a ->> 'refused')::int = 4 from answer), 'only the change that still fits is made');
select pg_temp.check((select a -> 'results' -> 1 ->> 'problem' like 'Its page changed%' and a -> 'results' -> 2 ->> 'problem' like 'No page%' and a -> 'results' -> 3 ->> 'problem' like '%no longer listed.' and a -> 'results' -> 4 ->> 'problem' like '%no longer listed.' from answer), 'each refusal says why');
select pg_temp.check(pg_temp.page('00000000-0000-4000-8000-000000000013') = 'vitamins / Vitamins & Minerals' and pg_temp.open('00000000-0000-4000-8000-000000000013') is null, 'the confirmed test moves and leaves the list');
select pg_temp.check(pg_temp.page('00000000-0000-4000-8000-000000000012') = 'general-health / General Health', 'the refused test does not');
update provider_tests set category = 'Longevity Tests', source_section = 'longevity-tests' where id = '00000000-0000-4000-8000-000000000013';
select pg_temp.check(pg_temp.page('00000000-0000-4000-8000-000000000013') = 'vitamins / Vitamins & Minerals', 'and stays there when the provider changes its section');
select pg_temp.check((select admin_user_id = '00000000-0000-4000-9000-000000000001' and old_value ->> 'canonical_category' = 'general-health' from admin_activity_log where action = 'test_category_confirmed'), 'the change log page shows who confirmed it');
select pg_temp.check((select t ->> 'id' = '00000000-0000-4000-8000-000000000003' and t ->> 'decided_by' = 'confirmed' from jsonb_array_elements(admin_category_review('APOLIPO') -> 'tests') t), 'any listed test can be looked up');
select pg_temp.check((admin_category_review('%') ->> 'matching')::int = 0, 'a search is plain text, not a pattern');
delete from test_category_decisions where provider_id = 'randox' and product_key = '/en-gb/product/home/new-iron';
select pg_temp.check(pg_temp.page('00000000-0000-4000-8000-000000000013') = 'vitamins / Vitamins & Minerals' and pg_temp.open('00000000-0000-4000-8000-000000000013') ->> 'decided_by' = 'none', 'without its decision a test keeps its page and waits for an admin');
update provider_tests set canonical_category = 'made-up' where id = '00000000-0000-4000-8000-000000000013';
select pg_temp.check(pg_temp.page('00000000-0000-4000-8000-000000000013') = 'vitamins / Vitamins & Minerals', 'an unknown category leaves it on the page it had');
select pg_temp.check(pg_temp.raises($$select admin_confirm_test_categories('[]')$$, '22023') and pg_temp.raises($$select admin_confirm_test_categories('{}')$$, '22023') and pg_temp.raises($$select admin_confirm_test_categories(null)$$, '22023'), 'an empty request is refused');

-- Even with the trigger off, a listed test cannot be stored without a page.
alter table provider_tests disable trigger trg_provider_tests_autoset_canonical;
select pg_temp.check(pg_temp.raises($$update provider_tests set canonical_category = null where id = '00000000-0000-4000-8000-000000000001'$$, '23514') and pg_temp.raises($$update provider_tests set canonical_category = 'antibody' where id = '00000000-0000-4000-8000-000000000001'$$, '23503'), 'no listed test can be stored without a page');
-- A row changed behind the rules is shown, with the page it should be on.
update provider_tests set canonical_category = 'heart' where id = '00000000-0000-4000-8000-000000000001';
alter table provider_tests enable trigger trg_provider_tests_autoset_canonical;
select pg_temp.check(pg_temp.open('00000000-0000-4000-8000-000000000001') @> '{"current":"heart","proposed":"general-health","decided_by":"confirmed"}', 'a test that disagrees with the rules is listed with its old and new page');

-- A section nobody wrote a rule for is found behind 200 newer tests.
insert into provider_tests (provider_id, test_name, source_section, canonical_category, url, created_at)
  select 'clinilabs', 'Newer ' || n, 'crowded-section', 'heart', 'https://www.clinilabs.co.uk/products/newer-' || n, now() + interval '1 day' from generate_series(1, 201) n;
insert into provider_tests (provider_id, test_name, source_section, canonical_category, url, created_at)
  values ('randox', 'Oldest', 'forgotten-section', 'heart', 'https://randoxhealth.com/en-GB/product/home/oldest', now() - interval '9 days');
-- A test with no section at all is open too, and names no section to write a rule for.
insert into provider_tests (provider_id, test_name, source_section, canonical_category, url, created_at)
  values ('randox', 'Sectionless', null, 'heart', 'https://randoxhealth.com/en-GB/product/home/sectionless', now() - interval '9 days'),
         ('randox', 'Sectionless two', '', 'heart', 'https://randoxhealth.com/en-GB/product/home/sectionless-two', now() - interval '9 days');
create temp table reviewed as select admin_category_review() as r;
select pg_temp.check((select jsonb_array_length(r -> 'tests') = 200 and not exists (select 1 from jsonb_array_elements(r -> 'tests') t where t ->> 'test_name' = 'Oldest') from reviewed), 'the list stops at 200 tests');
select pg_temp.check((select r -> 'sections_without_rule' @> '[{"provider_id":"randox","source_section":"forgotten-section","tests":1,"example":"Oldest"},{"provider_id":"clinilabs","source_section":"crowded-section","tests":201}]' from reviewed), 'the sections with no rule are counted over every open test');
select pg_temp.check((select not exists (select 1 from jsonb_array_elements(r -> 'sections_without_rule') n join provider_section_category_map m on m.provider_id = n ->> 'provider_id' and m.source_section = n ->> 'source_section') from reviewed), 'a section with a rule is not among them');
select pg_temp.check((select (r ->> 'open')::int >= 204 and not exists (select 1 from jsonb_array_elements(r -> 'sections_without_rule') n where coalesce(n ->> 'source_section', '') = '') from reviewed), 'and neither is a test with no section');
select pg_temp.check(admin_category_review('nothing like this') -> 'sections_without_rule' = (select r -> 'sections_without_rule' from reviewed), 'and do not depend on the search');
select pg_temp.check((admin_category_review('Randox Health') ->> 'matching')::int = (select count(*) from provider_tests where provider_id = 'randox' and is_active) and (admin_category_review('medichecks') ->> 'matching')::int > 0, 'a search finds a provider by its name, and by its id when it has no name');
delete from provider_tests where source_section in ('crowded-section', 'forgotten-section') or test_name like 'Sectionless%';

-- Who may do what.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-9000-000000000001","aal":"aal1"}', false);
select pg_temp.check(pg_temp.raises('select admin_category_review()', '42501') and pg_temp.raises($$select admin_confirm_test_categories('[{}]')$$, '42501') and pg_temp.raises($$select admin_set_category_rule('randox', 'x', 'heart')$$, '42501'), 'an admin without two-step sign-in is refused');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-9000-000000000001","aal":"aal2"}', false);
select set_config('test.admin', 'off', false);
select pg_temp.check(pg_temp.raises('select admin_category_review()', '42501') and pg_temp.raises($$select admin_confirm_test_categories('[{}]')$$, '42501') and pg_temp.raises($$select admin_set_category_rule('randox', 'x', 'heart')$$, '42501'), 'a signed-in visitor is refused');
select pg_temp.check((select bool_and(not has_function_privilege('anon', f, 'execute')) from unnest(array['admin_category_review(text)', 'admin_confirm_test_categories(jsonb)', 'admin_set_category_rule(text,text,text)', 'category_for_test(text,text,text)', 'provider_test_product_key(text)', 'is_listed_provider(text)', 'category_section_key(text)']) f), 'visitors cannot call any of it');
select pg_temp.check((select bool_and(not has_function_privilege('authenticated', f, 'execute')) from unnest(array['category_for_test(text,text,text)', 'log_test_category_change()', 'apply_category_rule_change()', 'apply_category_decision_change()', 'provider_tests_autoset_canonical()']) f), 'browsers cannot call the internal parts');
set role anon;
select pg_temp.check((select count(*) = 17 from category_pages), 'the list of pages is public');
select pg_temp.check(pg_temp.raises('select count(*) from test_category_decisions', '42501'), 'decisions are not');
reset role;
set role authenticated;
select pg_temp.check((select count(*) = 0 from test_category_decisions), 'a signed-in visitor sees no decision');
select pg_temp.check(pg_temp.raises($$insert into category_pages values ('x', 'X', '/x')$$, '42501') and pg_temp.raises($$delete from test_category_decisions$$, '42501'), 'and can write neither table');
reset role;
select set_config('test.admin', 'on', false), set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-9000-000000000001","aal":"aal2"}', false);
set role authenticated;
select pg_temp.check((select count(*) > 700 from test_category_decisions), 'an admin with two-step sign-in reads the decisions');
reset role;
-- The admin check asks for two-step sign-in. The table asks again, in case that check is ever loosened.
create or replace function public.has_role(_user_id uuid, _role public.app_role) returns boolean language sql stable as 'select true';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-9000-000000000001","aal":"aal1"}', false);
set role authenticated;
select pg_temp.check((select count(*) = 0 from test_category_decisions), 'without two-step sign-in nobody does, whatever the admin check says');
reset role;
do $$ begin raise notice 'ALL PASSED'; end $$;
