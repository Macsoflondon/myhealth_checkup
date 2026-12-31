-- Scenarios for 20261231224537_clinician_review_only_when_stated.sql, run by
-- run-sync-data.sh after the migration has run twice on the rows it set up.
\set ON_ERROR_STOP on

do $$
declare
  v_bad text;
begin
  -- Each test's name says what it must hold now.
  select string_agg(t.test_name || ' holds ' || coalesce(t.gp_review_included::text, 'null'), '; ' order by t.test_name)
    into v_bad
  from public.provider_tests t
  where coalesce(t.gp_review_included::text, 'null') <> split_part(t.test_name, ' -> ', 2);
  if v_bad is not null then
    raise exception 'FAIL: %', v_bad;
  end if;
  raise notice 'ok: a true from the default, a typed true and a new Lola test are set to not stated';
  raise notice 'ok: a true or a null the new-test path wrote on what it read is kept';
  raise notice 'ok: a false is left for the next sync';

  if exists (
    select 1 from public.provider_tests t join public.tests_before b using (id)
    where (t.updated_at, t.scraped_at, t.last_validated_at, t.price, t.is_active, t.test_name)
      is distinct from (b.updated_at, b.scraped_at, b.last_validated_at, b.price, b.is_active, b.test_name)
  ) then
    raise exception 'FAIL: the correction moved a date or changed another column';
  end if;
  raise notice 'ok: no date and no other column of any test moved';

  if (select count(*) from public.product_change_log) <> (select n from public.logs_before)
    or exists (select 1 from public.provider_test_history)
    or exists (select 1 from public.provider_price_changes)
  then
    raise exception 'FAIL: the correction wrote a log or history row';
  end if;
  raise notice 'ok: no change log, history or price change row was written';

  if exists (
    select 1 from pg_trigger
    where tgrelid = 'public.provider_tests'::regclass and not tgisinternal and tgenabled <> 'O'
  ) then
    raise exception 'FAIL: a trigger of provider_tests was left switched off';
  end if;
  raise notice 'ok: every trigger of provider_tests is on again';

  if (
    select array_agg(t.test_name order by t.test_name)
    from private.gp_review_included_before_20261231 s join public.provider_tests t on t.id = s.provider_test_id
  ) is distinct from (
    select array_agg(b.test_name order by b.test_name)
    from public.tests_before b
    where b.gp_review_included is true and split_part(b.test_name, ' -> ', 2) = 'null'
  ) then
    raise exception 'FAIL: the undo table does not hold exactly the tests that were changed';
  end if;
  raise notice 'ok: the tests that were changed are recorded, so the change can be undone';
end $$;

-- A new test that states nothing is not stated, whoever adds it.
insert into public.provider_tests (provider_id, test_name) values ('lola-health', 'added after the migration');
do $$
begin
  if (select gp_review_included from public.provider_tests where test_name = 'added after the migration') is not null then
    raise exception 'FAIL: a test added without the column still claims a review';
  end if;
  raise notice 'ok: a test added without the column holds not stated, never true';
end $$;
delete from public.provider_tests where test_name = 'added after the migration';

do $$ begin raise notice 'SYNC DATA: ALL PASSED'; end $$;
