-- Assertions for the provider record migrations (20261231100000 to 20261231100200).
-- Each check raises on failure. run-provider-record.sh builds the database:
-- listing_before, listing_columns_before and tests_before hold the listing and
-- the stored rows as they stood before the three migrations ran.

-- 1. The listing kept its shape, its rows and every other column -------------------
do $$
declare
  v_bad text;
  v_n bigint;
begin
  select string_agg(format('%s %s', coalesce(b.attname, a.attname), coalesce(a.type, 'gone')), '; ') into v_bad
  from public.listing_columns_before b
  full join (
    select a.attnum, a.attname, format_type(a.atttypid, a.atttypmod) as type
    from pg_attribute a
    where a.attrelid = 'public.unified_provider_tests'::regclass and a.attnum > 0 and not a.attisdropped
  ) a using (attnum)
  where (b.attname, b.type) is distinct from (a.attname, a.type)
    and (a.attnum, a.attname, a.type) is distinct from (39, 'in_stock', 'boolean');
  if v_bad is not null then raise exception 'FAIL: the listing''s columns changed: %', v_bad; end if;
  select count(*) into v_n from pg_attribute a
  where a.attrelid = 'public.unified_provider_tests'::regclass and a.attnum > 0 and not a.attisdropped;
  if v_n <> 39 or (select count(*) from public.listing_columns_before) <> 38 then
    raise exception 'FAIL: the listing has % columns', v_n;
  end if;
  raise notice 'ok: the listing keeps its 38 columns, in the same order, with the same types, and gains in_stock as the 39th';

  select count(*) into v_n
  from public.listing_before b
  left join public.unified_provider_tests u on u.id = b.id
  where u.id is null;
  if v_n > 0 then raise exception 'FAIL: % tests left the listing', v_n; end if;

  select string_agg(b.test_name, '; ') into v_bad
  from public.listing_before b
  join public.unified_provider_tests u on u.id = b.id
  where to_jsonb(b) - array['lab_ukas_accredited', 'lab_cqc_regulated', 'lab_iso15189', 'total_expected_cost', 'location_options']
    is distinct from
      to_jsonb(u) - array['lab_ukas_accredited', 'lab_cqc_regulated', 'lab_iso15189', 'total_expected_cost', 'location_options', 'in_stock'];
  if v_bad is not null then raise exception 'FAIL: another column of the listing changed: %', v_bad; end if;

  select string_agg(format('%s %s -> %s', b.test_name, b.total_expected_cost, u.total_expected_cost), '; ') into v_bad
  from public.listing_before b
  join public.unified_provider_tests u on u.id = b.id
  where b.total_expected_cost is distinct from u.total_expected_cost;
  if v_bad is not null then raise exception 'FAIL: a listed total changed: %', v_bad; end if;
  select count(*) into v_n from public.listing_before;
  raise notice 'ok: all % real tests are listed with the same 33 other columns and the same total', v_n;
end $$;

-- 2. The corrections changed the stored columns and nothing else --------------------
do $$
declare
  v_bad text;
  v_totals bigint;
  v_flags bigint;
begin
  select string_agg(t.id::text, '; ') into v_bad
  from public.tests_before b
  join public.provider_tests t on t.id = b.id
  where (b.updated_at, b.scraped_at, b.last_validated_at)
    is distinct from (t.updated_at, t.scraped_at, t.last_validated_at);
  if v_bad is not null then raise exception 'FAIL: a date moved on %', v_bad; end if;
  if exists (select 1 from public.product_change_log)
    or exists (select 1 from public.provider_test_history)
    or exists (select 1 from public.provider_price_changes)
  then
    raise exception 'FAIL: the corrections wrote a log, history or price change row';
  end if;
  raise notice 'ok: no updated_at, scraped_at or last_validated_at moved, and no log, history or price change row was written';

  select count(*) filter (where b.total_expected_cost is distinct from t.total_expected_cost),
    count(*) filter (where (b.lab_ukas_accredited, b.lab_cqc_regulated, b.lab_iso15189)
      is distinct from (t.lab_ukas_accredited, t.lab_cqc_regulated, t.lab_iso15189))
    into v_totals, v_flags
  from public.tests_before b
  join public.provider_tests t on t.id = b.id;
  if v_totals = 0 or v_flags = 0 then
    raise exception 'FAIL: nothing was corrected (% totals, % flags)', v_totals, v_flags;
  end if;
  if v_totals <> (select count(*) from private.stored_totals_before_20261231)
    or v_flags <> (select count(*) from private.accreditation_flags_before_20261231)
    or exists (
      select 1 from public.tests_before b
      join private.stored_totals_before_20261231 s on s.provider_test_id = b.id
      where s.total_expected_cost is distinct from b.total_expected_cost)
    or exists (
      select 1 from public.tests_before b
      join private.accreditation_flags_before_20261231 s on s.provider_test_id = b.id
      where (s.lab_ukas_accredited, s.lab_cqc_regulated, s.lab_iso15189)
        is distinct from (b.lab_ukas_accredited, b.lab_cqc_regulated, b.lab_iso15189))
  then
    raise exception 'FAIL: the old values were not kept for every corrected test';
  end if;
  raise notice 'ok: % stored totals and % sets of flags were corrected, and the old values are kept', v_totals, v_flags;

  select string_agg(t.tgname, ', ') into v_bad
  from pg_trigger t
  where t.tgrelid = 'public.provider_tests'::regclass and not t.tgisinternal and t.tgenabled <> 'O';
  if v_bad is not null then raise exception 'FAIL: left switched off: %', v_bad; end if;
  raise notice 'ok: every trigger on provider_tests is on again';
end $$;

-- 3. The stored total is the listed total ---------------------------------------
do $$
declare
  v_bad text;
begin
  select string_agg(format('%s stored %s, listed %s', t.test_name, t.total_expected_cost, u.total_expected_cost), '; ')
    into v_bad
  from public.provider_tests t
  join public.unified_provider_tests u on u.id = t.id
  where t.total_expected_cost is distinct from u.total_expected_cost;
  if v_bad is not null then raise exception 'FAIL: stored and listed totals differ: %', v_bad; end if;
  if (select count(*) from public.provider_tests where is_active)
    <> (select count(*) from public.unified_provider_tests) then
    raise exception 'FAIL: the listing does not hold every listed test';
  end if;
  raise notice 'ok: the stored total equals the listed total on every listed test';

  select string_agg(format('%s %s', t.test_name, coalesce(t.total_expected_cost::text, 'empty')), '; ') into v_bad
  from public.provider_tests t
  where t.id::text like '00000000-0000-4000-9000-%'
    and t.total_expected_cost is distinct from
      case t.test_name when 'Gone, wrong total' then 130 when 'Gone, unknown provider' then 50 end;
  if v_bad is not null then raise exception 'FAIL: tests no longer listed: %', v_bad; end if;
  raise notice 'ok: a test no longer listed holds the rule''s total too (130 with the Clinilabs fee, empty without a price)';
end $$;

-- 4. One rule, on insert, on update and when a rule or a mapping row changes --------
insert into public.provider_metadata (slug, provider_name) values ('scratch-lab', 'Scratch Lab');
insert into public.provider_tests
  (id, provider_id, provider_test_id, test_name, price, sample_type, clinic_visit_available, home_kit_available,
   clinic_phlebotomy_cost, clinical_review_type, clinical_review_fee, total_expected_cost, is_addon,
   lab_ukas_accredited, lab_cqc_regulated, lab_iso15189)
values
  -- A provider with a fee rule: Clinilabs, from £30 for the blood draw.
  ('00000000-0000-4000-a000-000000000001', 'clinilabs', 's1', 'Fee rule', 100, 'Venous blood', true, false, null, null, null, 1, false, null, null, null),
  -- A fee on the test's own row: Goodbody Clinic sets it test by test.
  ('00000000-0000-4000-a000-000000000002', 'goodbody-clinic', 's2', 'Fee on the row', 60, 'Venous blood', true, false, 20, null, null, 1, false, null, null, null),
  -- Neither.
  ('00000000-0000-4000-a000-000000000003', 'scratch-lab', 's3', 'No fee known', 50, 'Venous blood', true, false, null, null, null, 1, false, true, true, true),
  ('00000000-0000-4000-a000-000000000004', 'clinilabs', 's4', 'Price empty', null, 'Venous blood', true, false, null, null, null, 1, false, null, null, null),
  ('00000000-0000-4000-a000-000000000005', 'clinilabs', 's5', 'Price nought', 0, 'Venous blood', true, false, null, null, null, 1, false, null, null, null),
  -- A review nobody can avoid, and one that is a choice.
  ('00000000-0000-4000-a000-000000000006', 'medichecks', 's6', 'Review included', 40, 'Finger-prick', false, true, null, 'mandatory', 15, 1, false, null, null, null),
  ('00000000-0000-4000-a000-000000000007', 'medichecks', 's7', 'Review optional', 40, 'Finger-prick', false, true, null, 'optional', 15, 1, false, null, null, null),
  -- Every other word the rule knows, each with a fee beside it.
  ('00000000-0000-4000-a000-000000000009', 'medichecks', 's9', 'Review not included', 40, 'Finger-prick', false, true, null, 'not_included', 15, 1, false, null, null, null),
  ('00000000-0000-4000-a000-000000000010', 'medichecks', 's10', 'Review not available', 40, 'Finger-prick', false, true, null, 'not_available', 15, 1, false, null, null, null),
  ('00000000-0000-4000-a000-000000000011', 'medichecks', 's11', 'Review by a GP', 40, 'Finger-prick', false, true, null, 'gp_included', 15, 1, false, null, null, null),
  ('00000000-0000-4000-a000-000000000012', 'medichecks', 's12', 'Review with no fee stated', 40, 'Finger-prick', false, true, null, 'mandatory', null, 1, false, null, null, null),
  -- No sample stated: the mapping row says.
  ('00000000-0000-4000-a000-000000000008', 'clinilabs', 's8', 'Sample from the mapping', 70, null, true, false, null, null, null, 1, false, null, null, null);
select cache.refresh_unified_provider_tests(true);

create function pg_temp.assert_totals(p_step text, p_want jsonb) returns void language plpgsql as $$
declare
  v_bad text;
begin
  select string_agg(format('%s stored %s, listed %s, wanted %s', t.test_name,
    coalesce(t.total_expected_cost::text, 'empty'), coalesce(u.total_expected_cost::text, 'empty'),
    coalesce(w.value::text, 'empty')), '; ') into v_bad
  from jsonb_each(p_want) w
  join public.provider_tests t on t.provider_test_id = w.key
  left join public.unified_provider_tests u on u.id = t.id
  where t.total_expected_cost is distinct from nullif(w.value, 'null')::text::numeric
    or u.total_expected_cost is distinct from t.total_expected_cost;
  if v_bad is not null then raise exception 'FAIL: %: %', p_step, v_bad; end if;
  if (select count(*) from jsonb_each(p_want) w join public.provider_tests t on t.provider_test_id = w.key)
    <> (select count(*) from jsonb_each(p_want)) then
    raise exception 'FAIL: %: a test is missing', p_step;
  end if;
  raise notice 'ok: %', p_step;
end $$;

select pg_temp.assert_totals(
  'a fee rule (130), a fee on the row (80), neither (50), no price and price 0 (empty), a review that is included (55, by a GP too), optional, not included, not available or without a fee (40): stored and listed agree, whatever the writer sent',
  '{"s1": 130, "s2": 80, "s3": 50, "s4": null, "s5": null, "s6": 55, "s7": 40, "s8": 100, "s9": 40, "s10": 40, "s11": 55, "s12": 40}');

-- An update of an input, and an update that tries to set the total itself.
update public.provider_tests set clinic_phlebotomy_cost = 25 where provider_test_id = 's2';
update public.provider_tests set total_expected_cost = 999 where provider_test_id = 's3';
update public.provider_tests set price = 45 where provider_test_id = 's5';
select cache.refresh_unified_provider_tests(true);
select pg_temp.assert_totals('an input that changes moves the total, and a total a writer sets is replaced',
  '{"s2": 85, "s3": 50, "s5": 75}');

-- A fee rule that is added, changed and removed reaches the stored total at once.
do $$
declare
  v_updated timestamptz;
begin
  select updated_at into v_updated from public.provider_tests where provider_test_id = 's3';
  insert into public.provider_collection_fee_rules (provider_id, route, fee_type, fee_amount, source_url, verified_at)
  values ('scratch-lab', 'clinic_only', 'fixed', 12, 'https://example.test/fees', '2026-12-30');
  if (select total_expected_cost from public.provider_tests where provider_test_id = 's3') is distinct from 62 then
    raise exception 'FAIL: a new fee rule did not reach the stored total';
  end if;
  update public.provider_collection_fee_rules set fee_amount = 14 where provider_id = 'scratch-lab';
  if (select total_expected_cost from public.provider_tests where provider_test_id = 's3') is distinct from 64 then
    raise exception 'FAIL: a changed fee rule did not reach the stored total';
  end if;
  -- A rule that changes nothing for a test leaves the test alone.
  select updated_at into v_updated from public.provider_tests where provider_test_id = 's1';
  update public.provider_collection_fee_rules set note = 'Reworded.' where provider_id = 'clinilabs';
  if (select updated_at from public.provider_tests where provider_test_id = 's1') is distinct from v_updated then
    raise exception 'FAIL: a rule change that moves no total touched a test';
  end if;
  raise notice 'ok: a fee rule added (62) or changed (64) reaches the stored total in the same transaction, and a reworded rule touches no test';
end $$;
select cache.refresh_unified_provider_tests(true);
select pg_temp.assert_totals('the listing shows the same total after its refresh', '{"s3": 64, "s1": 130}');
delete from public.provider_collection_fee_rules where provider_id = 'scratch-lab';
select cache.refresh_unified_provider_tests(true);
select pg_temp.assert_totals('a fee rule removed takes its fee off again', '{"s3": 50}');

-- The mapping row: a sample that is not blood takes no blood-draw fee, and a
-- review fee held on the mapping counts when the test holds none.
insert into public.provider_test_mapping (id, provider_id, provider_test_id, sample_type, updated_at)
values ('00000000-0000-4000-b000-000000000001', 'clinilabs', 's8', 'urine', '2026-12-01');
insert into public.provider_test_mapping (id, provider_id, provider_test_id, clinical_review_type, clinical_review_fee, updated_at)
values ('00000000-0000-4000-b000-000000000002', 'clinilabs', 's1', 'mandatory', 20, '2026-12-01');
select cache.refresh_unified_provider_tests(true);
select pg_temp.assert_totals('a mapping row added: a urine sample drops the blood-draw fee (70), a review fee is added (150)',
  '{"s8": 70, "s1": 150}');
update public.provider_test_mapping set clinical_review_fee = 25 where id = '00000000-0000-4000-b000-000000000002';
update public.provider_test_mapping set availability_status = 'discontinued' where id = '00000000-0000-4000-b000-000000000001';
select cache.refresh_unified_provider_tests(true);
select pg_temp.assert_totals('a mapping row changed (155) or no longer in use (100)', '{"s1": 155, "s8": 100}');

-- Which of several mapping rows counts: the one for this very test, then one
-- that holds details, then the newest. Stored and listed must pick the same.
insert into public.provider_test_mapping (id, provider_id, provider_test_id, provider_test_uuid, clinical_review_type, clinical_review_fee, updated_at)
values
  ('00000000-0000-4000-b000-000000000003', 'clinilabs', 's1', null, 'mandatory', 40, '2026-12-20'),
  ('00000000-0000-4000-b000-000000000004', 'clinilabs', 's1', null, null, null, '2026-12-25');
select cache.refresh_unified_provider_tests(true);
select pg_temp.assert_totals('of two mapping rows with details the newer counts (170), ahead of a newer empty one', '{"s1": 170}');
update public.provider_test_mapping set provider_test_uuid = '00000000-0000-4000-a000-000000000001'
where id = '00000000-0000-4000-b000-000000000002';
select cache.refresh_unified_provider_tests(true);
select pg_temp.assert_totals('the mapping row of this very test counts first (155)', '{"s1": 155}');
delete from public.provider_test_mapping where provider_test_id in ('s1', 's8');
select cache.refresh_unified_provider_tests(true);
select pg_temp.assert_totals('with every mapping row gone the test''s own columns decide (130, 100)', '{"s1": 130, "s8": 100}');

-- A history row records the stored total, whatever the writer sent.
do $$
declare
  v_known numeric;
  v_unknown numeric;
begin
  insert into public.provider_test_history (provider_test_id, provider_id, test_name, price, total_expected_cost)
  values ('00000000-0000-4000-a000-000000000001', 'clinilabs', 'Fee rule', 100, 100)
  returning total_expected_cost into v_known;
  insert into public.provider_test_history (provider_test_id, provider_id, test_name, price, total_expected_cost)
  values (null, 'clinilabs', 'No such test', 100, 100)
  returning total_expected_cost into v_unknown;
  if v_known is distinct from 130 or v_unknown is not null then
    raise exception 'FAIL: history totals % and %', v_known, v_unknown;
  end if;
  raise notice 'ok: a history row records the stored total (130), and none for a test the catalogue does not hold';
end $$;

-- 5. The rule and the listing's own fee columns agree on every combination ----------
insert into public.provider_tests
  (provider_id, provider_test_id, test_name, price, sample_type, home_kit_available, clinic_visit_available,
   home_phlebotomy_option, clinic_phlebotomy_cost, home_phlebotomy_cost, collection_fee, collection_fee_type,
   is_addon, clinical_review_type, clinical_review_fee)
select p.id, 'grid-' || row_number() over (), 'Grid ' || row_number() over (), 50, s.sample, k.kit, c.clinic,
  h.cost is not null, cc.cost, h.cost, case when s.sample = 'Urine' then 35 end, f.fee_type,
  a.addon, r.review_type, r.review_fee
from (values ('clinilabs'), ('goodbody-clinic'), ('lola-health'), ('london-health-company'),
  ('london-medical-laboratory'), ('medical-diagnosis'), ('medichecks'), ('randox'),
  ('sports-blood-tests'), ('scratch-lab')) p (id)
cross join (values (true), (false)) k (kit)
cross join (values (true), (false)) c (clinic)
cross join (values (null::numeric), (0), (20)) cc (cost)
cross join (values (null::numeric), (40)) h (cost)
cross join (values (null::text), ('self_arranged')) f (fee_type)
cross join (values ('Venous blood'), ('Urine'), ('')) s (sample)
cross join (values (false), (true)) a (addon)
cross join (values (null::text, null::numeric), ('mandatory', 15)) r (review_type, review_fee);
select cache.refresh_unified_provider_tests(true);
do $$
declare
  v_rows bigint;
  v_bad bigint;
  v_fees bigint;
begin
  select count(*), count(*) filter (where u.collection_fee_type in ('fixed', 'from')) into v_rows, v_fees
  from public.unified_provider_tests u where u.test_name like 'Grid %';
  if v_rows <> 5760 or v_fees = 0 then raise exception 'FAIL: the grid holds % rows, % with a fee', v_rows, v_fees; end if;

  select count(*) into v_bad
  from public.unified_provider_tests u
  where u.total_expected_cost is distinct from round(
    nullif(u.price, 0)
      + case when u.collection_fee_type in ('fixed', 'from') then u.collection_fee_amount else 0 end
      + case
          when u.clinical_review_type is not null
           and u.clinical_review_type <> all (array['optional', 'not_included', 'not_available'])
          then coalesce(u.clinical_review_fee, 0)
          else 0
        end, 2);
  if v_bad > 0 then
    raise exception 'FAIL: on % rows the total is not the price plus the fee and review the listing shows', v_bad;
  end if;

  select count(*) into v_bad
  from public.provider_tests t
  join public.unified_provider_tests u on u.id = t.id
  where t.total_expected_cost is distinct from u.total_expected_cost;
  if v_bad > 0 then raise exception 'FAIL: stored and listed totals differ on % rows', v_bad; end if;
  raise notice 'ok: on % combinations of provider, route, cost, sample, add-on and review the total is the price plus the fee and review shown, stored and listed', v_rows;
end $$;
delete from public.provider_tests where provider_test_id like 'grid-%';
select cache.refresh_unified_provider_tests(true);

-- 6. Stock, and where a sample can be given -----------------------------------------
insert into public.provider_tests
  (id, provider_id, provider_test_id, test_name, price, sample_type, home_kit_available, clinic_visit_available,
   home_phlebotomy_option, home_phlebotomy_cost, is_addon, in_stock, location_options)
values
  ('00000000-0000-4000-d000-000000000001', 'scratch-lab', 'l1', 'Kit only', 30, 'Finger-prick', true, false, false, null, false, true, '["clinic_visit"]'),
  ('00000000-0000-4000-d000-000000000002', 'scratch-lab', 'l2', 'Clinic or nurse', 30, 'Venous blood', false, true, null, 40, false, false, '["home_kit"]'),
  ('00000000-0000-4000-d000-000000000003', 'scratch-lab', 'l3', 'All three', 30, 'Finger-prick or venous', true, true, true, null, false, null, null),
  ('00000000-0000-4000-d000-000000000004', 'scratch-lab', 'l4', 'Nothing stated', 30, 'Venous blood', null, null, null, null, false, true, '["home_kit", "clinic_visit"]'),
  ('00000000-0000-4000-d000-000000000005', 'scratch-lab', 'l5', 'Nothing sold', 30, 'Venous blood', false, false, false, 0, false, true, '["clinic_visit"]'),
  ('00000000-0000-4000-d000-000000000006', 'scratch-lab', 'l6', 'Add-on', 10, null, true, false, null, null, true, true, null);
select cache.refresh_unified_provider_tests(true);
do $$
declare
  v_bad text;
  v_sold_out bigint;
  v_unknown bigint;
begin
  select string_agg(u.test_name, '; ') into v_bad
  from public.provider_tests t
  join public.unified_provider_tests u on u.id = t.id
  where u.in_stock is distinct from t.in_stock;
  if v_bad is not null then raise exception 'FAIL: the listing''s stock differs from the stored one: %', v_bad; end if;
  select count(*) filter (where in_stock is false), count(*) filter (where in_stock is null)
    into v_sold_out, v_unknown
  from public.unified_provider_tests;
  -- One real Medichecks test and "Clinic or nurse" are sold out. One real Randox test and "All three" are unknown.
  if v_sold_out <> 2 or v_unknown <> 2
    or (select count(*) from public.unified_provider_tests) <> (select count(*) from public.provider_tests where is_active) then
    raise exception 'FAIL: % sold out and % of unknown stock are listed', v_sold_out, v_unknown;
  end if;
  raise notice 'ok: a sold-out test stays listed with in_stock false, a test of unknown stock shows it empty, never false, and every other test shows what is stored';

  select string_agg(format('%s %s', u.test_name, coalesce(u.location_options::text, 'empty')), '; ') into v_bad
  from public.unified_provider_tests u
  join (values
    ('Kit only', '["home_kit"]'::jsonb),
    ('Clinic or nurse', '["clinic_visit", "home_visit"]'),
    ('All three', '["home_kit", "clinic_visit", "home_visit"]'),
    ('Nothing stated', null),
    ('Nothing sold', null),
    ('Add-on', '["home_kit"]')
  ) w (test_name, want) on w.test_name = u.test_name
  where u.location_options is distinct from w.want;
  if v_bad is not null then raise exception 'FAIL: where a sample can be given: %', v_bad; end if;
  raise notice 'ok: location_options lists home_kit, clinic_visit and home_visit in that order for what the test is sold with, and is empty when nothing is stated or sold';

  -- On every listed test: the two flags beside it, the nurse visit, nothing from the stored column.
  select string_agg(u.test_name, '; ') into v_bad
  from public.unified_provider_tests u
  join public.provider_tests t on t.id = u.id
  where u.location_options is distinct from (
      select jsonb_agg(w.place order by w.ord)
      from (values (1, 'home_kit', t.home_kit_available is true),
        (2, 'clinic_visit', t.clinic_visit_available is true),
        (3, 'home_visit', coalesce(t.home_phlebotomy_option, false) or coalesce(t.home_phlebotomy_cost > 0, false))
      ) w (ord, place, sold)
      where w.sold)
    or u.location_options @> '["nowhere"]'::jsonb
    or (u.location_options is not null and jsonb_typeof(u.location_options) <> 'array');
  if v_bad is not null then raise exception 'FAIL: location_options contradicts the routes on: %', v_bad; end if;
  if not exists (select 1 from public.provider_tests where is_active and location_options @> '["nowhere"]'::jsonb) then
    raise exception 'FAIL: the stored column no longer holds the value the listing must ignore';
  end if;
  raise notice 'ok: on every listed test location_options agrees with home_kit_available, clinic_visit_available and the nurse visit, and nothing comes from the stored column';
end $$;
-- A writer who changes the stored column changes nothing in the listing.
update public.provider_tests set location_options = '["nowhere"]'::jsonb where provider_test_id = 'l1';
select cache.refresh_unified_provider_tests(true);
do $$
begin
  if (select location_options from public.unified_provider_tests where test_name = 'Kit only') is distinct from '["home_kit"]'::jsonb then
    raise exception 'FAIL: the stored location_options reached the listing';
  end if;
  raise notice 'ok: a stored location_options a writer sets never reaches the listing';
end $$;
delete from public.provider_tests where provider_test_id in ('l1', 'l2', 'l3', 'l4', 'l5', 'l6');
select cache.refresh_unified_provider_tests(true);

-- 7. The flags follow the record -------------------------------------------------
do $$
declare
  v_bad text;
begin
  select string_agg(distinct u.provider_id, ', ') into v_bad
  from public.unified_provider_tests u
  join (values
    ('clinilabs', true, true, true),
    ('goodbody-clinic', null, true, null),
    ('lola-health', null, null, null),
    ('london-health-company', null, null, null),
    ('london-medical-laboratory', null, true, null),
    ('medical-diagnosis', true, true, true),
    ('medichecks', true, null, true),
    ('randox', true, true, true),
    ('sports-blood-tests', null, null, null)
  ) w (provider_id, ukas, cqc, iso) on w.provider_id = u.provider_id
  where (u.lab_ukas_accredited, u.lab_cqc_regulated, u.lab_iso15189) is distinct from (w.ukas, w.cqc, w.iso);
  if v_bad is not null then raise exception 'FAIL: listed flags differ from the record for %', v_bad; end if;
  if (select count(distinct provider_id) from public.unified_provider_tests
      where provider_id <> 'scratch-lab' and provider_id <> 'new-provider') <> 9 then
    raise exception 'FAIL: the fixture no longer lists all nine providers';
  end if;
  raise notice 'ok: each of the nine providers shows the flags its record gives: a verified row shows, a claimed or empty one does not';

  select string_agg(t.test_name, '; ') into v_bad
  from public.provider_tests t
  left join public.unified_provider_tests u on u.id = t.id
  where (t.lab_ukas_accredited, t.lab_cqc_regulated, t.lab_iso15189) is distinct from (
      private.provider_accreditation_shown(t.provider_id, 'ukas'),
      private.provider_accreditation_shown(t.provider_id, 'cqc'),
      private.provider_accreditation_shown(t.provider_id, 'iso15189'))
    or (t.is_active and (t.lab_ukas_accredited, t.lab_cqc_regulated, t.lab_iso15189)
      is distinct from (u.lab_ukas_accredited, u.lab_cqc_regulated, u.lab_iso15189));
  if v_bad is not null then raise exception 'FAIL: stored flags differ from the record: %', v_bad; end if;
  if exists (select 1 from public.provider_tests
      where lab_ukas_accredited is false or lab_cqc_regulated is false or lab_iso15189 is false)
    or exists (select 1 from public.unified_provider_tests
      where lab_ukas_accredited is false or lab_cqc_regulated is false or lab_iso15189 is false) then
    raise exception 'FAIL: a flag is false';
  end if;
  raise notice 'ok: the stored flags equal the record on every test, listed or not, and no flag is ever false';

  if exists (select 1 from public.provider_tests
      where provider_test_id in ('s3', 'gone-3')
        and (lab_ukas_accredited, lab_cqc_regulated, lab_iso15189) is distinct from (null::boolean, null::boolean, null::boolean)) then
    raise exception 'FAIL: a provider with no record shows a flag';
  end if;
  raise notice 'ok: a provider with no record shows no flag, even when the writer sent true';
end $$;

-- A row that changes reaches the tests at once and the listing after its refresh.
do $$
declare
  v_case record;
  v_refresh text;
begin
  delete from cache.catalogue_changes where true;
  insert into public.provider_accreditations (provider_id, scheme, status)
  values ('scratch-lab', 'ukas', 'claimed'), ('scratch-lab', 'cqc', 'none');
  if not exists (select 1 from cache.catalogue_changes where source = 'provider_accreditations:insert') then
    raise exception 'FAIL: a change to the record does not mark the listing for a refresh';
  end if;
  for v_case in
    select * from (values
      (1, 'ukas', 'claimed', null, null::boolean, null::boolean),
      (2, 'ukas', 'verified', 'Lab No. 1', null, true),
      (3, 'ukas', 'none', null, null, null),
      -- The owner's word shows only with a reference recorded.
      (4, 'ukas', 'owner_confirmed', null, null, null),
      (5, 'ukas', 'owner_confirmed', 'Lab No. 1', null, true),
      -- A CQC registration shows only when it covers testing.
      (6, 'cqc', 'verified', '1-1', null, null),
      (7, 'cqc', 'verified', '1-1', false, null),
      (8, 'cqc', 'verified', '1-1', true, true),
      (9, 'cqc', 'owner_confirmed', null, true, null),
      (10, 'cqc', 'owner_confirmed', '1-1', true, true),
      (11, 'cqc', 'claimed', '1-1', true, null)
    ) c (step, scheme, status, reference, covers_testing, want)
    order by 1
  loop
    update public.provider_accreditations
    set status = v_case.status, reference = v_case.reference, covers_testing = v_case.covers_testing,
        checked_on = case when v_case.status in ('verified', 'owner_confirmed') then date '2026-12-30' end
    where provider_id = 'scratch-lab' and scheme = v_case.scheme;
    if (select case v_case.scheme when 'ukas' then lab_ukas_accredited else lab_cqc_regulated end
        from public.provider_tests where provider_test_id = 's3') is distinct from v_case.want then
      raise exception 'FAIL: step % (% %) did not reach the stored flag', v_case.step, v_case.scheme, v_case.status;
    end if;
    v_refresh := cache.refresh_unified_provider_tests();
    if (select case v_case.scheme when 'ukas' then lab_ukas_accredited else lab_cqc_regulated end
        from public.unified_provider_tests where test_name = 'No fee known') is distinct from v_case.want
      or (select lab_iso15189 from public.unified_provider_tests where test_name = 'No fee known') is not null then
      raise exception 'FAIL: step % (% %) did not reach the listing (%)', v_case.step, v_case.scheme, v_case.status, v_refresh;
    end if;
  end loop;
  raise notice 'ok: UKAS shows when verified, or owner_confirmed with a reference; CQC only when it also covers testing; each change reaches the stored flag at once and the listing at its next refresh';

  update public.provider_accreditations set status = 'verified', reference = 'Lab No. 1', checked_on = date '2026-12-30'
  where provider_id = 'scratch-lab' and scheme = 'ukas';
  delete from public.provider_accreditations where provider_id = 'scratch-lab' and scheme = 'ukas';
  update public.provider_accreditations set status = 'none', reference = null, covers_testing = null
  where provider_id = 'scratch-lab' and scheme = 'cqc';
  if exists (select 1 from public.provider_tests where provider_test_id = 's3'
      and (lab_ukas_accredited is not null or lab_cqc_regulated is not null)) then
    raise exception 'FAIL: a deleted row left its flag behind';
  end if;
  raise notice 'ok: a row that is deleted takes its flag with it';

  -- A writer cannot set a flag.
  update public.provider_tests set lab_ukas_accredited = true, lab_cqc_regulated = true, lab_iso15189 = true
  where provider_id = 'lola-health';
  if exists (select 1 from public.provider_tests where provider_id = 'lola-health'
      and (lab_ukas_accredited or lab_cqc_regulated or lab_iso15189)) then
    raise exception 'FAIL: a writer set a flag the record does not give';
  end if;
  raise notice 'ok: a flag a writer sets is replaced by the record';
end $$;

-- What the record refuses.
do $$
declare
  v_case record;
  v_refused integer := 0;
begin
  for v_case in
    select * from (values
      ('verified without a reference', $q$insert into public.provider_accreditations (provider_id, scheme, status, checked_on) values ('scratch-lab', 'iso15189', 'verified', '2026-12-30')$q$),
      ('verified without a date', $q$insert into public.provider_accreditations (provider_id, scheme, status, reference) values ('scratch-lab', 'iso15189', 'verified', 'Lab No. 1')$q$),
      ('owner_confirmed without a date', $q$insert into public.provider_accreditations (provider_id, scheme, status) values ('scratch-lab', 'iso15189', 'owner_confirmed')$q$),
      ('an unknown scheme', $q$insert into public.provider_accreditations (provider_id, scheme, status) values ('scratch-lab', 'mhra', 'none')$q$),
      ('an unknown status', $q$insert into public.provider_accreditations (provider_id, scheme, status) values ('scratch-lab', 'iso15189', 'pending')$q$),
      ('a register address that is not https', $q$insert into public.provider_accreditations (provider_id, scheme, status, register_url) values ('scratch-lab', 'iso15189', 'none', 'ukas.com/27641')$q$),
      ('an evidence address that is empty text', $q$insert into public.provider_accreditations (provider_id, scheme, status, evidence_url) values ('scratch-lab', 'iso15189', 'none', '')$q$),
      ('a blank reference', $q$insert into public.provider_accreditations (provider_id, scheme, status, reference) values ('scratch-lab', 'iso15189', 'claimed', ' ')$q$),
      ('a provider that is not listed', $q$insert into public.provider_accreditations (provider_id, scheme, status) values ('nobody', 'ukas', 'none')$q$),
      ('a second row for the same scheme', $q$insert into public.provider_accreditations (provider_id, scheme, status) values ('clinilabs', 'ukas', 'none')$q$)
    ) c (what, statement)
  loop
    begin
      execute v_case.statement;
      raise exception 'FAIL: the record accepted %', v_case.what;
    exception
      when check_violation or foreign_key_violation or unique_violation then v_refused := v_refused + 1;
    end;
  end loop;
  if v_refused <> 10 then raise exception 'FAIL: % of 10 refused', v_refused; end if;
  raise notice 'ok: the record refuses % things: verified without a reference or a date, owner_confirmed without a date, an unknown scheme, status or provider, a bad or empty address, a blank reference, a duplicate', v_refused;
end $$;

-- 8. Who reads what -------------------------------------------------------------
do $$
declare
  v_shown bigint;
  v_all bigint;
begin
  select count(*) filter (where is_shown), count(*) into v_shown, v_all from public.provider_accreditations;
  if v_all <> 28 or v_shown <> 13 then
    raise exception 'FAIL: the record holds % rows, % shown', v_all, v_shown;
  end if;
  raise notice 'ok: the record holds the 27 seeded rows (13 shown) and one test row';
end $$;

set role anon;
do $$
declare
  v_rows bigint;
begin
  select count(*) into v_rows from public.provider_accreditations;
  if v_rows <> 13 or exists (
    select 1 from public.provider_accreditations where status <> 'verified' or not is_shown
  ) then
    raise exception 'FAIL: a visitor reads % rows of the record', v_rows;
  end if;
  if not exists (
    select 1 from public.provider_accreditations
    where provider_id = 'clinilabs' and scheme = 'ukas' and reference = 'Lab No. 27641' and checked_on = date '2026-08-13'
  ) then
    raise exception 'FAIL: a visitor cannot read what backs a badge';
  end if;
  if not exists (
    select 1 from public.provider_accreditations
    where provider_id = 'medichecks' and scheme = 'ukas' and holder_is_partner
      and holder_name = 'Eurofins Clinical Diagnostics UK Ltd, Inuvi Diagnostics Ltd, The Doctors Laboratory Ltd'
      and register_url is null and evidence_url is null and scope_note is null
  ) or not exists (
    select 1 from public.provider_accreditations
    where provider_id = 'randox' and scheme = 'cqc' and covers_testing and holder_name = 'Randox Health London Ltd'
  ) then
    raise exception 'FAIL: a visitor cannot read who holds an accreditation';
  end if;
  begin
    perform note from public.provider_accreditations;
    raise exception 'FAIL: a visitor reads the research notes';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.provider_accreditations (provider_id, scheme, status) values ('lola-health', 'ukas', 'none');
    raise exception 'FAIL: a visitor writes to the record';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.provider_accreditations set status = 'verified' where provider_id = 'clinilabs';
    raise exception 'FAIL: a visitor changes the record';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.admin_provider_accreditations();
    raise exception 'FAIL: a visitor reads the admin view of the record';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from private.accreditation_flags_before_20261231;
    raise exception 'FAIL: a visitor reads the old flags';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok: a visitor reads the 13 shown rows with their holder, reference and date, never a claimed or empty one, never the notes, and writes nothing';
end $$;
reset role;

insert into public.user_roles (user_id, role) values
  ('00000000-0000-4000-c000-000000000001', 'admin'),
  ('00000000-0000-4000-c000-000000000002', 'user');
set role authenticated;
do $$
declare
  v_rows bigint;
  v_bad text;
begin
  perform set_config('request.jwt.claims', '{"sub": "00000000-0000-4000-c000-000000000002", "aal": "aal2"}', true);
  if (select count(*) from public.provider_accreditations) <> 13 then
    raise exception 'FAIL: a signed-in member reads more than the shown rows';
  end if;
  begin
    perform 1 from public.admin_provider_accreditations();
    raise exception 'FAIL: a member reads the admin view of the record';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims', '{"sub": "00000000-0000-4000-c000-000000000001", "aal": "aal1"}', true);
  begin
    perform 1 from public.admin_provider_accreditations();
    raise exception 'FAIL: an admin without a two-step sign-in reads the record';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims', '{"sub": "00000000-0000-4000-c000-000000000001", "aal": "aal2"}', true);
  select count(*) into v_rows from public.admin_provider_accreditations();
  -- Nine providers, the test provider, and one that lists a test without being in provider_metadata.
  if v_rows <> 33 then raise exception 'FAIL: the admin view holds % rows', v_rows; end if;
  select string_agg(format('%s %s', r.provider_name, r.scheme), '; ') into v_bad
  from public.admin_provider_accreditations() r
  left join (values
    ('Lola Health', 'ukas', 'claimed', null, false),
    ('Lola Health', 'cqc', 'none', null, false),
    ('Medichecks', 'cqc', 'claimed', null, false),
    ('London Health Company', 'cqc', 'claimed', 'Location ID 1-21620242165', false),
    ('London Health Company', 'ukas', 'none', null, false),
    ('EDGE', 'cqc', 'claimed', null, false),
    ('EDGE', 'ukas', 'claimed', null, false),
    ('Clinilabs', 'iso15189', 'verified', 'Lab No. 27641', true),
    ('Scratch Lab', 'iso15189', null, null, false),
    ('new-provider', 'ukas', null, null, false)
  ) w (provider_name, scheme, status, reference, is_shown)
    on w.provider_name = r.provider_name and w.scheme = r.scheme
  where w.provider_name is not null
    and (r.status, r.reference, r.is_shown) is distinct from (w.status, w.reference, w.is_shown);
  if v_bad is not null then raise exception 'FAIL: the admin view differs: %', v_bad; end if;
  if not exists (
    select 1 from public.admin_provider_accreditations() r
    where r.provider_id = 'lola-health' and r.scheme = 'cqc' and r.covers_testing is false and not r.is_shown
  ) or not exists (
    select 1 from public.admin_provider_accreditations() r
    where r.provider_id = 'medichecks' and r.scheme = 'cqc' and r.covers_testing and r.holder_is_partner
      and r.status = 'claimed' and not r.is_shown
  ) then
    raise exception 'FAIL: the admin view does not show what a CQC row covers';
  end if;
  if not exists (
    select 1 from public.admin_provider_accreditations() r
    where r.provider_id = 'clinilabs' and r.scheme = 'ukas'
      and r.note like 'UKAS ISO 15189:2022 (Lab No. 27641%'
      and r.research_source = 'claude/clinilabs-accreditation-research-2026-08-13.md'
      and r.checked_on = date '2026-08-13' and r.listed_tests > 0
  ) or not exists (
    select 1 from public.admin_provider_accreditations() r
    where r.provider_id = 'sports-blood-tests' and r.scheme = 'ukas' and r.checked_on = date '2026-12-29'
      and r.note like '%The owner signed it off on 07/11/2026 on the provider''s statement%'
  ) then
    raise exception 'FAIL: the admin view does not show what backs a row';
  end if;
  raise notice 'ok: an admin with a two-step sign-in reads every provider and scheme (33 rows) with its note, source and test count; a gap shows as a gap; nobody else does';
end $$;
reset role;

do $$
begin
  raise notice 'ALL PASSED';
end $$;
