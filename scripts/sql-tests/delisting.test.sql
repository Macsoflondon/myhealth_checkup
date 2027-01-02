\set ON_ERROR_STOP 1
-- Which tests the delisting job may hide (20270102174322), which products stay
-- out of the catalogue (20270102174323) and what taking out a junk label does to
-- the count (20270102174324). Run by run-price-sync.sh on a throwaway database.

create function pg_temp.check(cond boolean, what text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FAIL: %', what; end if;
  raise notice 'ok: %', what;
end $$;

-- 1. The gate ------------------------------------------------------------------
-- Ten tests read an hour ago, and one nobody has seen for 80 hours.
create function pg_temp.start(p text) returns void language sql as $$
  delete from public.provider_tests; delete from public.scrape_runs; delete from public.product_change_log;
  insert into public.provider_tests (provider_id, test_name, url, is_active, last_validated_at)
    select p, 'Read ' || n, 'https://shop.test/product/' || n, true, now() - interval '1 hour' from generate_series(1, 10) n;
  insert into public.provider_tests (provider_id, test_name, url, is_active, last_validated_at)
    values (p, 'Gone', 'https://shop.test/product/gone', true, now() - interval '80 hours');
$$;
create function pg_temp.run(p text, fn text, state text, ago interval, meta jsonb default null) returns void language sql as $$
  insert into public.scrape_runs (provider_id, scraper_function, status, started_at, metadata) values (p, fn, state, now() - ago, meta);
$$;
create function pg_temp.answer() returns jsonb language sql as $$
  select public.reconcile_delisted_provider_tests() -> 'providers' -> 0
$$;
create function pg_temp.listed() returns bigint language sql as $$
  select count(*) from public.provider_tests where is_active
$$;

select pg_temp.start('medical-diagnosis');
select pg_temp.run('medical-diagnosis', 'mhc-page-scrape', 'success', make_interval(mins => 10 + 3 * n)) from generate_series(1, 5) n;
select pg_temp.check((pg_temp.answer() ->> 'hidden')::int = 1, 'five good batches: the test nobody has seen for 72 hours is hidden');
select pg_temp.check((select count(*) = 1 from public.product_change_log where change_type = 'delisted_auto' and old_value ->> 'test_name' = 'Gone'), 'and the change log says a job hid it');
select pg_temp.check(pg_temp.listed() = 10, 'the ten tests that were read stay listed');

select pg_temp.start('medical-diagnosis');
select pg_temp.run('medical-diagnosis', fn, 'success', interval '1 hour')
  from unnest(array['trigger-all-scrapers', 'apify-ingest', 'sync-apify-data', 'medical-diagnosis-scraper', 'mhc-image-sync', null]) fn;
select pg_temp.run('medical-diagnosis', 'mhc-page-scrape', 'success', interval '1 hour', '{"dry_run": true}');
select pg_temp.check(pg_temp.answer() ->> 'skipped' = 'no_recent_successful_run', 'an old price function, an import, a picture run or a trial run proves nothing');
select pg_temp.check(pg_temp.listed() = 11, 'so nothing is hidden');

do $$
declare v_state text;
begin
  foreach v_state in array array['partial', 'error', 'running', 'unheard of'] loop
    perform pg_temp.start('medical-diagnosis');
    perform pg_temp.run('medical-diagnosis', 'mhc-page-scrape', 'success', make_interval(mins => 10 + 3 * n)) from generate_series(1, 4) n;
    perform pg_temp.run('medical-diagnosis', 'mhc-page-scrape', v_state, interval '30 minutes');
    perform pg_temp.check(pg_temp.answer() ->> 'skipped' = 'last_cycle_incomplete' and pg_temp.listed() = 11,
      format('one batch "%s" beside four good ones: nothing is hidden', v_state));
  end loop;
end $$;

select pg_temp.start('medical-diagnosis');
select pg_temp.run('medical-diagnosis', 'mhc-page-scrape', 'error', interval '7 hours 5 minutes');
select pg_temp.run('medical-diagnosis', 'mhc-page-scrape', 'success', interval '20 minutes');
select pg_temp.run('medical-diagnosis', 'medical-diagnosis-scraper', 'error', interval '20 minutes');
select pg_temp.run('randox', 'mhc-randox-scrape', 'error', interval '20 minutes');
select pg_temp.check((pg_temp.answer() ->> 'hidden')::int = 1, 'an older failure, an old function''s failure or another provider''s holds nothing back');

select pg_temp.start('medical-diagnosis');
select pg_temp.run('medical-diagnosis', 'mhc-page-scrape', 'success', interval '12 hours 5 minutes');
select pg_temp.check(pg_temp.answer() ->> 'skipped' = 'no_recent_successful_run', 'a success over twelve hours old proves nothing');

select pg_temp.start('medical-diagnosis');
select pg_temp.run('medical-diagnosis', 'mhc-page-scrape', 'success', interval '1 hour');
update public.provider_tests set last_validated_at = now() - interval '30 hours' where test_name in ('Read 1', 'Read 2', 'Read 3');
select pg_temp.check(pg_temp.answer() ->> 'skipped' = 'coverage_below_80_percent', 'the 80 per cent rule still holds');
select pg_temp.check(not has_function_privilege('authenticated', 'public.reconcile_delisted_provider_tests()', 'execute')
  and not has_function_privilege('anon', 'public.reconcile_delisted_provider_tests()', 'execute')
  and has_function_privilege('service_role', 'public.reconcile_delisted_provider_tests()', 'execute'), 'only the service key may run the job');

-- 2. Excluded products -----------------------------------------------------------
delete from public.provider_tests;
create function pg_temp.adds(p text, n text, u text) returns boolean language plpgsql as $$
declare v_id integer;
begin
  insert into public.provider_tests (provider_id, test_name, url, is_active)
    values (p, n, 'https://randoxhealth.com/en-GB/product/' || u, true) returning id into v_id;
  return v_id is not null;
end $$;
select pg_temp.check((select count(*) = 5 and bool_and(name_key is not null and cardinality(name_words) > 0) from public.provider_test_exclusions), 'the five excluded products each have a name and its words');
select pg_temp.check(not pg_temp.adds('randox', 'Heart trace', 'clinic/ecg/?x=1'), 'the same address is refused, as before');
do $$
declare v_name text;
begin
  foreach v_name in array array['ECG Test', '12-lead ECG', 'Mole Screening', 'Mole Mapping & Screening', 'H Pylori Breath Test',
    'H. pylori breath test™', 'UTI Test', 'Home UTI Test Kit', 'Level 3 Award in Introduction to Phlebotomy Course', 'Phlebotomy Training'] loop
    perform pg_temp.check(not pg_temp.adds('randox', v_name, 'home/new-address-' || md5(v_name)), format('"%s" is refused at a new address', v_name));
  end loop;
  -- Listed Randox tests, and names that only look alike.
  foreach v_name in array array['STI Urine Screen', 'The Complete STI Screen', 'Gut Microbiome Test', 'Nutrition & Lifestyle DNA Home Test Kit',
    'Molecular Allergy Test', 'H Pylori Stool Test', ''] loop
    perform pg_temp.check(pg_temp.adds('randox', v_name, 'home/' || md5(v_name)), format('"%s" is not refused', v_name));
  end loop;
end $$;
select pg_temp.check(pg_temp.adds('clinilabs', 'UTI Test', 'uti'), 'another provider''s test is not refused');

-- The hidden rows stay stored, and cannot be switched on.
alter table public.provider_tests disable trigger trg_block_excluded_provider_tests;
insert into public.provider_tests (provider_id, test_name, url, is_active) values ('randox', 'Renamed since', 'https://randoxhealth.com/en-GB/product/clinic/uti-test', false);
alter table public.provider_tests enable trigger trg_block_excluded_provider_tests;
create function pg_temp.refused(stmt text) returns boolean language plpgsql as $$
begin
  execute stmt; return false;
exception when check_violation then return sqlerrm like 'This product is on the exclusion list%';
end $$;
select pg_temp.check(pg_temp.refused($$update public.provider_tests set is_active = true where test_name = 'Renamed since'$$), 'an excluded product cannot be switched on, and the refusal says why');
select pg_temp.check(pg_temp.refused($$update public.provider_tests set test_name = 'UTI Test' where test_name = 'STI Urine Screen'$$), 'a listed test cannot become one');
update public.provider_tests set last_validated_at = now() where test_name = 'Renamed since';
update public.provider_tests set url = url || '/', is_active = true where test_name = 'Gut Microbiome Test';
select pg_temp.check((select is_active from public.provider_tests where test_name = 'Gut Microbiome Test'), 'other tests are written as usual');

-- 3. Junk labels -------------------------------------------------------------------
create function pg_temp.stored(list jsonb, stated integer) returns text language plpgsql as $$
declare v text;
begin
  insert into public.provider_tests (provider_id, test_name, biomarkers_list, biomarker_count)
    values ('clinilabs', 'Junk', list, stated) returning biomarkers_list::text || ' ' || coalesce(biomarker_count::text, '-') into v;
  return v;
end $$;
select pg_temp.check(pg_temp.stored('["TSH", "Add to basket"]', 34) = '["TSH"] 34', 'an advertised count stays as stated when a junk label goes');
select pg_temp.check(pg_temp.stored('["TSH", "Add to basket"]', 2) = '["TSH"] 1', 'a count that was the length of the list follows it');
select pg_temp.check(pg_temp.stored('["TSH", "Add to basket"]', null) = '["TSH"] 1', 'an empty count is filled from the clean list');
select pg_temp.check(pg_temp.stored('["TSH"]', 34) = '["TSH"] 34', 'a clean list changes nothing');
-- However Postgres joins the labels, the names keep the provider's order.
create function pg_temp.kept(plan text) returns boolean language plpgsql as $$
begin
  perform set_config('enable_nestloop', (plan = 'nestloop')::text, true), set_config('enable_hashjoin', (plan = 'hashjoin')::text, true),
    set_config('enable_mergejoin', (plan = 'mergejoin')::text, true);
  return pg_temp.stored('["Zinc", "Urea", "Add to basket", "Ferritin", "Albumin", "TSH"]', 40) = '["Zinc", "Urea", "Ferritin", "Albumin", "TSH"] 40';
end $$;
select pg_temp.check(pg_temp.kept(plan), 'a cleaned list keeps its order (' || plan || ')') from unnest(array['nestloop', 'hashjoin', 'mergejoin']) plan;
\echo ALL PASSED
