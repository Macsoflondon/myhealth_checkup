-- The database works out a test's total expected cost, once.
--
-- What was wrong on 30/12/2026: provider_tests.total_expected_cost was written
-- by each price sync in its own way (price plus a fee held on the test's own
-- row, price plus the clinic cost, or the price alone), while the public
-- listing unified_provider_tests worked its total out from the fee rules in
-- provider_collection_fee_rules. Read with SELECT, on the 765 listed tests:
--   Clinilabs                  137 of 139 stored lower than the listing
--   London Medical Laboratory   37 of 37 stored lower than the listing
--   EDGE                        12 of 12 stored empty
--   the other six providers      0
-- Public pages read the listing, so they were right. The stored column was
-- wrong wherever it is read: Crux Control, and provider_test_history, which
-- copied it on every run.
--
-- What this does:
--   1. private.provider_test_expected_total() is the one rule: the price, plus
--      the fee of the cheapest way to give the sample, plus a review fee nobody
--      can avoid. It takes the same steps as the listing did, and from
--      20261231100200 the listing calls it, so the two cannot drift.
--   2. A trigger writes provider_tests.total_expected_cost from it on every
--      insert and update. Whatever a sync sends in that column is replaced.
--   3. A change to a fee rule, or to the mapping row the listing reads a review
--      fee or a sample type from, reaches the stored total in the same
--      transaction, on the rows whose total really changes.
--   4. provider_test_history.total_expected_cost is copied from the test when a
--      history row is written, whatever the writer sent.
--   5. The rows that differ today are corrected: 186 listed tests (above) and
--      the tests no longer listed that differ. Nothing else on a row changes:
--      not updated_at, scraped_at or last_validated_at, and no row is added to
--      product_change_log, provider_test_history or provider_price_changes.
--      Older history rows keep the total that was stored when they were written.
--
-- The ten triggers on provider_tests were read first (30/12/2026). Two of them
-- change a row on any update: update_provider_tests_updated_at sets updated_at,
-- and trg_provider_tests_autoset_canonical works the category out again, which
-- can write product_change_log through provider_tests_log_category_change.
-- The correction below switches the row triggers off for its one statement.
--
-- Safe to run twice. On an empty copy it changes no row.
--
-- Undo:
--   drop trigger zz_provider_tests_expected_total on public.provider_tests;
--   drop trigger provider_collection_fee_rules_reach_totals on public.provider_collection_fee_rules;
--   drop trigger provider_collection_fee_rules_reach_totals_truncate on public.provider_collection_fee_rules;
--   drop trigger provider_test_mapping_reach_totals on public.provider_test_mapping;
--   drop trigger provider_test_mapping_reach_totals_truncate on public.provider_test_mapping;
--   drop trigger provider_test_history_total_from_test on public.provider_test_history;
--   update public.provider_tests t set total_expected_cost = s.total_expected_cost
--     from private.stored_totals_before_20261231 s where s.provider_test_id = t.id;
--   The functions can go once 20261231100200 is undone (the listing calls the first).

create schema if not exists private;

-- 1. The one rule ----------------------------------------------------------------
-- The steps and their names are those of the listing (migration 20261229130000,
-- section 4): sampled, sold, charged, cheapest. A change to one belongs in both;
-- scripts/sql-tests/run-provider-record.sh fails when they disagree.
-- plpgsql, so each session plans the rule once: it runs for every test written.
create or replace function private.provider_test_expected_total(
  p_provider_id text,
  p_price numeric,
  p_is_addon boolean,
  p_sample_type text,
  p_mapping_sample_type text,
  p_home_kit_available boolean,
  p_clinic_visit_available boolean,
  p_home_phlebotomy_option boolean,
  p_home_phlebotomy_cost numeric,
  p_clinic_phlebotomy_cost numeric,
  p_collection_fee numeric,
  p_collection_fee_type text,
  p_clinical_review_type text,
  p_clinical_review_fee numeric,
  p_mapping_review_type text,
  p_mapping_review_fee numeric
)
returns numeric
language plpgsql
stable
set search_path = ''
as $$
begin
  return (
    with rules as (
      -- One row, empty when the provider has no rule.
      select
        max(r.fee_type) filter (where r.route = 'home_kit') as kit_type,
        max(r.fee_amount) filter (where r.route = 'home_kit') as kit_amount,
        max(r.fee_type) filter (where r.route = 'clinic_only') as clinic_type,
        max(r.fee_amount) filter (where r.route = 'clinic_only') as clinic_amount,
        max(r.fee_type) filter (where r.route = 'any') as any_type,
        max(r.fee_amount) filter (where r.route = 'any') as any_amount,
        max(r.fee_amount) filter (where r.route = 'home_visit') as visit_amount,
        max(r.fee_type) filter (where r.route = 'own_draw') as own_type
      from public.provider_collection_fee_rules r
      where r.provider_id = p_provider_id
    ), sampled as (
      select
        -- The test's own wording first. The mapping row is older.
        case
          when nullif(btrim(p_sample_type), '') is null then p_mapping_sample_type
          when p_sample_type ~* 'capillary|quickdraw' then 'capillary'
          when p_sample_type ~* 'nail' then 'nail'
          when p_sample_type ~* 'semen|sperm' then 'semen'
          when p_sample_type ~* 'venous|blood' and p_sample_type ~* 'urine|swab|stool|saliva' then 'multiple'
          when p_sample_type ~* 'urine' and p_sample_type ~* 'swab' then 'urine_or_swab'
          when p_sample_type ~* 'finger' and p_sample_type ~* 'venous|blood' then 'multiple'
          when p_sample_type ~* 'finger' then 'finger_prick'
          when p_sample_type ~* 'venous|blood' then 'venous'
          when p_sample_type ~* 'saliva' then 'saliva'
          when p_sample_type ~* 'stool|faec' then 'stool'
          when p_sample_type ~* 'urine' then 'urine'
          when p_sample_type ~* 'cheek|buccal' then 'buccal_swab'
          when p_sample_type ~* 'swab' then 'swab'
          else 'other'
        end as norm_sample_type,
        -- Type and fee from the same source, never one from each.
        coalesce(p_clinical_review_type, p_mapping_review_type) as review_type,
        case when p_clinical_review_type is not null then p_clinical_review_fee else p_mapping_review_fee end as review_fee
    ), sold as (
      select s.*,
        s.norm_sample_type is null or s.norm_sample_type = any (array['venous', 'finger_prick', 'capillary', 'multiple']) as is_blood,
        p_is_addon is not true and p_home_kit_available is true as sells_kit,
        p_is_addon is not true and p_clinic_visit_available is true as sells_clinic,
        p_is_addon is not true and (p_home_phlebotomy_cost > 0 or p_home_phlebotomy_option is true) as sells_visit
      from sampled s
    ), charged as (
      select s.*,
        s.is_blood and p_is_addon is not true and (
          p_collection_fee_type = 'self_arranged'
          or (p_collection_fee_type is null and s.sells_visit and r.own_type = 'none')
        ) as sells_own_draw,
        -- What each route adds to the price. Null when not sold or not stated.
        case when s.sells_kit then
          case when coalesce(r.kit_type, r.any_type) = 'none' then 0
               else case when r.kit_type is null then r.any_amount else r.kit_amount end
          end
        end as kit_fee,
        case when s.sells_clinic then
          case
            when not s.is_blood then
              case when coalesce(r.clinic_type, r.any_type) = 'none' then 0 else nullif(p_collection_fee, 0) end
            when case when r.clinic_type is null then r.any_amount else r.clinic_amount end > 0
              then case when r.clinic_type is null then r.any_amount else r.clinic_amount end
            when p_clinic_phlebotomy_cost > 0 then p_clinic_phlebotomy_cost
            when coalesce(r.clinic_type, r.any_type) = 'none' then 0
            when coalesce(r.clinic_type, r.any_type) = 'varies' then p_clinic_phlebotomy_cost
          end
        end as clinic_fee,
        case when s.sells_visit and s.is_blood
          then coalesce(r.visit_amount, nullif(p_home_phlebotomy_cost, 0))
        end as visit_fee
      from sold s
      cross join rules r
    ), cheapest as (
      select c.*,
        -- least() skips nulls, so a route with no stated fee never wins.
        least(c.kit_fee, c.clinic_fee, c.visit_fee, case when c.sells_own_draw then 0 end) as best_fee
      from charged c
    ), summed as (
      select
        -- No price, no total: a test without a price never shows its fee as one.
        round(
          nullif(p_price, 0)
            + coalesce(c.best_fee, 0::numeric)
            + case
                when c.review_type is not null
                 and c.review_type <> all (array['optional', 'not_included', 'not_available'])
                then coalesce(c.review_fee, 0::numeric)
                else 0::numeric
              end,
          2) as total
      from cheapest c
    )
    -- Pounds and pence, and never more than the stored column can hold.
    select case when abs(s.total) < 100000000 then s.total end
    from summed s
  );
end;
$$;
revoke all on function private.provider_test_expected_total(text, numeric, boolean, text, text, boolean, boolean, boolean, numeric, numeric, numeric, text, text, numeric, text, numeric) from public, anon, authenticated;
grant execute on function private.provider_test_expected_total(text, numeric, boolean, text, text, boolean, boolean, boolean, numeric, numeric, numeric, text, text, numeric, text, numeric) to service_role;
comment on function private.provider_test_expected_total(text, numeric, boolean, text, text, boolean, boolean, boolean, numeric, numeric, numeric, text, text, numeric, text, numeric) is
  'The one rule for a test''s total expected cost: the price, plus the fee of the cheapest way to give the sample (provider_collection_fee_rules and the test''s own costs), plus a review fee nobody can avoid. Empty when the test has no price. unified_provider_tests.total_expected_cost and provider_tests.total_expected_cost both come from here.';

-- The total of one stored test: its own columns, and the mapping row the listing reads.
create or replace function private.provider_test_total_for(p_test public.provider_tests)
returns numeric
language plpgsql
stable
set search_path = ''
as $$
declare
  v_sample_type text;
  v_review_type text;
  v_review_fee numeric;
begin
  -- The same row, by the same order, as the listing's own lookup. No row leaves the three empty.
  select m2.sample_type, m2.clinical_review_type, m2.clinical_review_fee
    into v_sample_type, v_review_type, v_review_fee
  from public.provider_test_mapping m2
  where m2.provider_id = p_test.provider_id
    and m2.provider_test_id = p_test.provider_test_id
    and m2.availability_status = 'available'
  order by (m2.provider_test_uuid = p_test.id) desc nulls last,
           (m2.sample_type is not null or m2.collection_method is not null or m2.collection_fee_type is not null or m2.clinical_review_type is not null) desc,
           m2.updated_at desc nulls last,
           m2.id
  limit 1;

  return private.provider_test_expected_total(
    p_test.provider_id, p_test.price, p_test.is_addon, p_test.sample_type, v_sample_type,
    p_test.home_kit_available, p_test.clinic_visit_available, p_test.home_phlebotomy_option,
    p_test.home_phlebotomy_cost, p_test.clinic_phlebotomy_cost, p_test.collection_fee,
    p_test.collection_fee_type, p_test.clinical_review_type, p_test.clinical_review_fee,
    v_review_type, v_review_fee);
end;
$$;
revoke all on function private.provider_test_total_for(public.provider_tests) from public, anon, authenticated;
grant execute on function private.provider_test_total_for(public.provider_tests) to service_role;
comment on function private.provider_test_total_for(public.provider_tests) is
  'The total expected cost of one row of provider_tests, by private.provider_test_expected_total(). It reads the mapping row the listing reads.';

-- 2. The stored column follows the rule on every write ------------------------------
create or replace function private.provider_tests_set_expected_total()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.total_expected_cost := private.provider_test_total_for(new);
  return new;
end;
$$;
revoke all on function private.provider_tests_set_expected_total() from public, anon, authenticated;
comment on function private.provider_tests_set_expected_total() is
  'Row trigger on provider_tests: writes total_expected_cost from the one rule, whatever the writer sent.';

-- zz: after every other BEFORE trigger, so it reads the row as it will be stored.
drop trigger if exists zz_provider_tests_expected_total on public.provider_tests;
create trigger zz_provider_tests_expected_total
  before insert or update on public.provider_tests
  for each row execute function private.provider_tests_set_expected_total();

-- 3. A changed fee rule or mapping row reaches the stored total ------------------------
create or replace function private.provider_tests_follow_totals(
  p_provider_id text default null,
  p_provider_test_id text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows bigint;
begin
  update public.provider_tests t
  set total_expected_cost = x.total
  from (
    select pt.id, private.provider_test_total_for(pt) as total
    from public.provider_tests pt
    where (p_provider_id is null or pt.provider_id = p_provider_id)
      and (p_provider_test_id is null or pt.provider_test_id = p_provider_test_id)
  ) x
  where x.id = t.id
    and t.total_expected_cost is distinct from x.total;
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;
revoke all on function private.provider_tests_follow_totals(text, text) from public, anon, authenticated;
comment on function private.provider_tests_follow_totals(text, text) is
  'Writes provider_tests.total_expected_cost from the one rule for every test, one provider or one provider test, and touches only the rows that differ. Returns how many it changed.';

create or replace function private.provider_collection_fee_rules_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'TRUNCATE' then
    perform private.provider_tests_follow_totals();
    return null;
  end if;
  if tg_op <> 'INSERT' then
    perform private.provider_tests_follow_totals(old.provider_id);
  end if;
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.provider_id is distinct from old.provider_id) then
    perform private.provider_tests_follow_totals(new.provider_id);
  end if;
  return null;
end;
$$;
revoke all on function private.provider_collection_fee_rules_changed() from public, anon, authenticated;
comment on function private.provider_collection_fee_rules_changed() is
  'Trigger on provider_collection_fee_rules: a changed fee reaches the stored totals of that provider in the same transaction.';

drop trigger if exists provider_collection_fee_rules_reach_totals on public.provider_collection_fee_rules;
create trigger provider_collection_fee_rules_reach_totals
  after insert or update or delete on public.provider_collection_fee_rules
  for each row execute function private.provider_collection_fee_rules_changed();
drop trigger if exists provider_collection_fee_rules_reach_totals_truncate on public.provider_collection_fee_rules;
create trigger provider_collection_fee_rules_reach_totals_truncate
  after truncate on public.provider_collection_fee_rules
  for each statement execute function private.provider_collection_fee_rules_changed();

create or replace function private.provider_test_mapping_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'TRUNCATE' then
    perform private.provider_tests_follow_totals();
    return null;
  end if;
  -- Any change can move which mapping row the listing reads: it orders them by
  -- updated_at. Only the tests of that provider test are worked out again.
  -- The listing never matches a mapping row without a provider test id.
  if tg_op <> 'INSERT' then
    if old.provider_test_id is not null then
      perform private.provider_tests_follow_totals(old.provider_id, old.provider_test_id);
    end if;
  end if;
  if tg_op = 'INSERT' or (tg_op = 'UPDATE'
    and (new.provider_id, new.provider_test_id) is distinct from (old.provider_id, old.provider_test_id))
  then
    if new.provider_test_id is not null then
      perform private.provider_tests_follow_totals(new.provider_id, new.provider_test_id);
    end if;
  end if;
  return null;
end;
$$;
revoke all on function private.provider_test_mapping_changed() from public, anon, authenticated;
comment on function private.provider_test_mapping_changed() is
  'Trigger on provider_test_mapping: a changed review fee or sample type reaches the stored total of the tests that read it, in the same transaction.';

drop trigger if exists provider_test_mapping_reach_totals on public.provider_test_mapping;
create trigger provider_test_mapping_reach_totals
  after insert or update or delete on public.provider_test_mapping
  for each row execute function private.provider_test_mapping_changed();
drop trigger if exists provider_test_mapping_reach_totals_truncate on public.provider_test_mapping;
create trigger provider_test_mapping_reach_totals_truncate
  after truncate on public.provider_test_mapping
  for each statement execute function private.provider_test_mapping_changed();

-- 4. A history row records the total the catalogue holds ---------------------------
-- Every writer stores the test first and its history row second.
create or replace function private.provider_test_history_set_total()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select t.total_expected_cost into new.total_expected_cost
  from public.provider_tests t
  where t.id = new.provider_test_id;
  return new;
end;
$$;
revoke all on function private.provider_test_history_set_total() from public, anon, authenticated;
comment on function private.provider_test_history_set_total() is
  'Row trigger on provider_test_history: total_expected_cost is the test''s stored total when the row is written, whatever the writer sent. Empty when the row names no stored test.';

drop trigger if exists provider_test_history_total_from_test on public.provider_test_history;
create trigger provider_test_history_total_from_test
  before insert on public.provider_test_history
  for each row execute function private.provider_test_history_set_total();

-- 5. Correct the rows that differ, and change nothing else ----------------------------
create table if not exists private.stored_totals_before_20261231 (
  provider_test_id uuid primary key,
  total_expected_cost numeric(10,2),
  recorded_at timestamptz not null default now()
);
alter table private.stored_totals_before_20261231 enable row level security;
revoke all on private.stored_totals_before_20261231 from public, anon, authenticated;
comment on table private.stored_totals_before_20261231 is
  'provider_tests.total_expected_cost as it stood before migration 20261231100100 wrote it from the one rule. Kept so the change can be undone.';

insert into private.stored_totals_before_20261231 (provider_test_id, total_expected_cost)
select t.id, t.total_expected_cost
from public.provider_tests t
where t.total_expected_cost is distinct from private.provider_test_total_for(t)
on conflict (provider_test_id) do nothing;

-- As in 20261231100000: the row triggers move updated_at (the sitemap's date)
-- and can write log rows, so they are off for this one statement and back on,
-- in one block. If anything fails, all of it is undone.
do $$
declare
  v_quiet text[];
  v_name text;
  v_before text;
  v_after text;
  v_rows bigint;
begin
  select coalesce(array_agg(t.tgname order by t.tgname), '{}') into v_quiet
  from pg_catalog.pg_trigger t
  where t.tgrelid = 'public.provider_tests'::regclass
    and not t.tgisinternal
    and t.tgenabled = 'O'
    and (t.tgtype & 1) = 1    -- for each row
    and (t.tgtype & 16) = 16  -- on update
    and t.tgname not like 'zz\_provider\_tests\_%';
  foreach v_name in array v_quiet loop
    execute format('alter table public.provider_tests disable trigger %I', v_name);
  end loop;

  select md5(coalesce(string_agg(t.id::text || '|' || coalesce(t.updated_at::text, '') || '|'
    || coalesce(t.scraped_at::text, '') || '|' || coalesce(t.last_validated_at::text, ''), ',' order by t.id), ''))
    into v_before
  from public.provider_tests t;

  v_rows := private.provider_tests_follow_totals();

  select md5(coalesce(string_agg(t.id::text || '|' || coalesce(t.updated_at::text, '') || '|'
    || coalesce(t.scraped_at::text, '') || '|' || coalesce(t.last_validated_at::text, ''), ',' order by t.id), ''))
    into v_after
  from public.provider_tests t;
  if v_after is distinct from v_before then
    raise exception 'The stored totals were corrected, but a date on provider_tests moved. Nothing was changed.';
  end if;

  foreach v_name in array v_quiet loop
    execute format('alter table public.provider_tests enable trigger %I', v_name);
  end loop;
  raise notice 'provider_tests: total_expected_cost corrected on % rows', v_rows;
end $$;

-- 6. Check -----------------------------------------------------------------------
do $$
declare
  v_bad bigint;
begin
  select count(*) into v_bad
  from public.provider_tests t
  where t.total_expected_cost is distinct from private.provider_test_total_for(t);
  if v_bad > 0 then
    raise exception '% tests still hold a total the rule does not give', v_bad;
  end if;
end $$;
