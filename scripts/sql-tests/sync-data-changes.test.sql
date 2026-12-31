-- Scenarios for 20261231190100_test_names_follow_the_provider.sql, run by
-- run-sync-data.sh after the migration has run twice.
\set ON_ERROR_STOP on

create function public.expect(p_ok boolean, p_what text) returns void language plpgsql as $$
begin
  if p_ok is distinct from true then
    raise exception 'FAIL: %', p_what;
  end if;
  raise notice 'ok: %', p_what;
end $$;

insert into public.provider_tests (id, provider_id, test_name, url, price) values
  ('00000000-0000-4000-8000-000000000001', 'london-health-company',
   'Essential Health MOT (16 Biomarkers)', 'https://shop.test/products/mot', 49);

select public.expect(
  (select earlier_slugs = '{}' from public.provider_tests where id = '00000000-0000-4000-8000-000000000001')
    and not exists (select 1 from public.product_change_log),
  'a new test has no earlier name and logs none');

-- A price sync renames it, as the service key: nobody is signed in.
grant select, insert, update on public.provider_tests to service_role;
set role service_role;
update public.provider_tests set test_name = 'Essential Health Check – 16 Biomarkers', price = 49
  where id = '00000000-0000-4000-8000-000000000001';
reset role;
select public.expect(
  (select earlier_slugs = array['essential-health-mot-16-biomarkers']
     from public.provider_tests where id = '00000000-0000-4000-8000-000000000001'),
  'the old name stays findable, in the form an address has');
select public.expect(
  (select count(*) = 1 and bool_and(change_type = 'name_changed'
      and provider_id = 'london-health-company'
      and provider_test_id = '00000000-0000-4000-8000-000000000001'
      and old_value = '{"test_name": "Essential Health MOT (16 Biomarkers)"}'
      and new_value ->> 'test_name' = 'Essential Health Check – 16 Biomarkers'
      and new_value ->> 'url' = 'https://shop.test/products/mot'
      and changed_by = 'automatic')
     from public.product_change_log),
  'one log row holds the old and the new name');

update public.provider_tests set test_name = test_name, price = 59
  where id = '00000000-0000-4000-8000-000000000001';
select public.expect(
  (select count(*) = 1 from public.product_change_log),
  'the same name written again logs nothing');

-- An admin renames it, and later the first name comes back.
select set_config('test.uid', '00000000-0000-4000-8000-0000000000aa', false);
update public.provider_tests set test_name = 'Health Check'
  where id = '00000000-0000-4000-8000-000000000001';
select public.expect(
  (select count(*) = 1 from public.product_change_log
     where changed_by = '00000000-0000-4000-8000-0000000000aa'),
  'a change by a signed-in admin names the admin');
update public.provider_tests set test_name = 'Essential Health MOT (16 Biomarkers)'
  where id = '00000000-0000-4000-8000-000000000001';
select public.expect(
  (select earlier_slugs = array['essential-health-check-16-biomarkers', 'health-check']
     from public.provider_tests where id = '00000000-0000-4000-8000-000000000001'),
  'a name that comes back is no longer an earlier one, and no name is kept twice');
update public.provider_tests set test_name = 'Essential Health MOT – 16 biomarkers'
  where id = '00000000-0000-4000-8000-000000000001';
select public.expect(
  (select cardinality(earlier_slugs) = 2
     from public.provider_tests where id = '00000000-0000-4000-8000-000000000001'),
  'a name with the same address form adds no earlier one');

select public.expect(
  (select private.test_name_slug('  TruCheck™ – Early Cancer | 5% ') = 'trucheck-early-cancer-5'
     and private.test_name_slug(null) = '' and private.test_name_slug('—') = ''),
  'the address form is the one the site makes');
select public.expect(
  not has_function_privilege('anon', 'public.log_test_name_change()', 'execute')
    and not has_function_privilege('authenticated', 'public.keep_earlier_test_slug()', 'execute'),
  'no visitor can call the trigger functions');
do $$ begin raise notice 'SYNC DATA CHANGES: ALL PASSED'; end $$;
