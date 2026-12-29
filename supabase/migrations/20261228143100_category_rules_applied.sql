-- Category pages and the confirmed page of every test (29/12/2026). Part 2 of 2: the rules.
--
-- One order decides a test's page, for every insert and update, whoever writes it:
--   1. the confirmed decision for its product address (test_category_decisions);
--   2. the rule for the provider's own section (provider_section_category_map);
--   3. the page it already has; and for a test nobody has placed, general health.
-- A test placed by 2 or 3 stays on the "Category normaliser" list in Crux Control until an admin
-- confirms it, so a new test can never go without a page, or be placed by a guess, unseen.
--
-- category_for_test() holds that order. The trigger, the normaliser and the rule panel all use it.
--
-- provider_tests.category is the label shown on cards, the test page and the quiz. Most were
-- guesses from the test's name and disagreed with the page. The label now always follows the page.
-- What a sync writes there (the provider's section or product type) is kept in source_section,
-- which the rules read.
--
-- Rows this changes on production (counted on 29/12/2026): 471 of the 739 listed tests. The page
-- of 202 changes and the label of 385. Each old value goes to product_change_log (change_type
-- 'category_changed'). No price, link, picture, description or biomarker changes. 25 rules are
-- corrected, 11 added and 5 removed.
--
-- Safe to run twice and on an empty copy. Undo:
--   1. recreate provider_tests_autoset_canonical(), provider_tests_autoclassify_upd() from the
--      versions before this file (20260927190000 and 20260627023637);
--   2. drop the triggers provider_tests_log_category_change, apply_category_rule_change and
--      apply_category_decision_change, and the constraints this file adds;
--   3. put the old values back:
--        update provider_tests t set canonical_category = l.old_value->>'canonical_category',
--          category = l.old_value->>'category'
--        from product_change_log l where l.change_type = 'category_changed'
--          and l.changed_by = 'category review 29/12/2026' and l.provider_test_id = t.id::text;
--   4. swap the old and new columns in the rule corrections below and run that update.

-- ---------------------------------------------------------------------------------------------
-- 1. The section rules, corrected.

create or replace function public.category_section_key(p_label text)
returns text
language sql
immutable
set search_path to ''
as $$
  select nullif(regexp_replace(regexp_replace(lower(coalesce(p_label, '')),
    '[^a-z0-9-]+', '-', 'g'), '^-+|-+$', '', 'g'), '')
$$;
comment on function public.category_section_key(text) is
  'The key a provider section is stored under in provider_section_category_map, as resolve_canonical_category() derives it.';
revoke all on function public.category_section_key(text) from public, anon;
grant execute on function public.category_section_key(text) to authenticated, service_role;

-- 25 rules sent a section to general health, or to a value no page lists, although it has a page.
with fix (provider_id, source_section, old_category, new_category) as (values
  ('clinilabs', 'diabetes', 'general-health', 'diabetes'),
  ('goodbody-clinic', 'diabetes', 'general-health', 'diabetes'),
  ('lola-health', 'diabetes', 'general-health', 'diabetes'),
  ('london-health-company', 'diabetes', 'general-health', 'diabetes'),
  ('london-medical-laboratory', 'diabetes', 'general-health', 'diabetes'),
  ('medical-diagnosis', 'diabetes', 'general-health', 'diabetes'),
  ('medichecks', 'diabetes', 'general-health', 'diabetes'),
  ('randox', 'diabetes', 'general-health', 'diabetes'),
  ('medichecks', 'allergy-testing', 'allergy', 'allergy-testing'),
  ('goodbody-clinic', 'allergy', 'general-health', 'allergy-testing'),
  ('london-medical-laboratory', 'allergy', 'general-health', 'allergy-testing'),
  ('randox', 'allergy-sensitivity', 'general-health', 'allergy-testing'),
  ('goodbody-clinic', 'digestive-health', 'gut-health', 'gut'),
  ('clinilabs', 'liver-function', 'general-health', 'liver'),
  ('goodbody-clinic', 'liver-function', 'general-health', 'liver'),
  ('lola-health', 'liver-function', 'general-health', 'liver'),
  ('london-health-company', 'liver-function', 'general-health', 'liver'),
  ('medichecks', 'liver-health', 'general-health', 'liver'),
  ('randox', 'liver-health', 'general-health', 'liver'),
  ('clinilabs', 'kidney-function', 'general-health', 'kidney-health'),
  ('goodbody-clinic', 'kidney-function', 'general-health', 'kidney-health'),
  ('london-health-company', 'kidney-function', 'general-health', 'kidney-health'),
  ('clinilabs', 'iron-anaemia', 'general-health', 'vitamins'),
  ('goodbody-clinic', 'iron-anaemia', 'general-health', 'vitamins'),
  ('london-health-company', 'iron-anaemia', 'general-health', 'vitamins')
)
update public.provider_section_category_map m
set canonical_category = f.new_category, needs_review = false
from fix f
where m.provider_id = f.provider_id
  and m.source_section = f.source_section
  and m.canonical_category = f.old_category;

-- Cholesterol belongs to the heart page: checked, no longer waiting for review.
update public.provider_section_category_map
set needs_review = false
where provider_id = 'goodbody-clinic' and source_section = 'cholesterol-lipids'
  and canonical_category = 'heart' and needs_review;

-- Eleven sections the syncs write had no rule. London Health Company writes one product type for
-- every kit, which says nothing about the page, so it has none on purpose.
insert into public.provider_section_category_map (provider_id, source_section, canonical_category)
values
  ('randox', 'comprehensive-blood-panels', 'general-health'),
  ('randox', 'thyroid-function', 'thyroid'),
  ('randox', 'fitness-performance', 'sports-performance'),
  ('randox', 'iron-anaemia', 'vitamins'),
  ('goodbody-clinic', 'allergies-and-intolerances', 'allergy-testing'),
  ('goodbody-clinic', 'gut-health', 'gut'),
  ('goodbody-clinic', 'energy', 'general-health'),
  ('london-medical-laboratory', 'sexual-health', 'sexual-health'),
  ('london-medical-laboratory', 'fertility', 'fertility'),
  ('london-medical-laboratory', 'allergy-and-intolerance', 'allergy-testing'),
  ('london-medical-laboratory', 'biological-age', 'general-health')
on conflict (provider_id, source_section) do nothing;

-- Five rules named a provider that does not exist. goodbody-clinic has the same five, unchanged:
--   ('goodbody', 'cancer', 'cancer-screening'), ('goodbody', 'hormones', 'hormones'),
--   ('goodbody', 'mens-health', 'mens-health'), ('goodbody', 'thyroid', 'thyroid'),
--   ('goodbody', 'womens-health', 'womens-health')
delete from public.provider_section_category_map where not public.is_listed_provider(provider_id);

-- Nothing on production matches this. On a copy built from older seeds it lets the checks below
-- be added, and leaves the rule waiting for review.
update public.provider_section_category_map m
set canonical_category = 'general-health', needs_review = true
where not exists (select 1 from public.category_pages p where p.slug = m.canonical_category);

alter table public.provider_section_category_map
  drop constraint if exists provider_section_category_map_page,
  drop constraint if exists provider_section_category_map_listed_provider,
  drop constraint if exists provider_section_category_map_section_key;
alter table public.provider_section_category_map
  add constraint provider_section_category_map_page
    foreign key (canonical_category) references public.category_pages (slug),
  add constraint provider_section_category_map_listed_provider
    check (public.is_listed_provider(provider_id)),
  add constraint provider_section_category_map_section_key
    check (source_section ~ '^[a-z0-9]+(-+[a-z0-9]+)*$');

-- ---------------------------------------------------------------------------------------------
-- 2. What decides a test's page.

create or replace function public.category_for_test(p_provider_id text, p_url text, p_section text)
returns table (canonical_category text, decided_by text, reason text)
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_rule text;
begin
  return query
    select d.canonical_category, 'confirmed'::text, d.reason
    from public.test_category_decisions d
    where d.provider_id = p_provider_id
      and d.product_key = public.provider_test_product_key(p_url);
  if found then
    return;
  end if;

  v_rule := public.resolve_canonical_category(p_provider_id, p_section);
  if v_rule is not null then
    return query select v_rule, 'rule'::text,
      format('Placed by the rule for the section "%s"', public.category_section_key(p_section));
  end if;
end;
$function$;
comment on function public.category_for_test(text, text, text) is
  'The page a test belongs on: its confirmed decision, else the rule for its section, else no row.';
revoke all on function public.category_for_test(text, text, text) from public, anon, authenticated;
grant execute on function public.category_for_test(text, text, text) to service_role;

-- Until now this only filled an empty category, so a wrong first value stayed for ever.
create or replace function public.provider_tests_autoset_canonical()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_category text;
begin
  -- A sync writes the provider's own section or product type in category.
  if coalesce(btrim(new.category), '') <> '' and (
    (tg_op = 'INSERT' and coalesce(new.source_section, '') = '')
    or (tg_op = 'UPDATE' and new.category is distinct from old.category
      and new.source_section is not distinct from old.source_section)
  ) then
    new.source_section := public.category_section_key(new.category);
  end if;

  -- The provider moved the product to a new address: its confirmed page goes with it.
  if tg_op = 'UPDATE' and new.url is distinct from old.url
    and new.provider_id = old.provider_id
    and public.provider_test_product_key(new.url) is not null
  then
    insert into public.test_category_decisions
      (provider_id, product_key, canonical_category, reason, test_name, decided_by, decided_at)
    select d.provider_id, public.provider_test_product_key(new.url), d.canonical_category,
      d.reason, new.test_name, d.decided_by, d.decided_at
    from public.test_category_decisions d
    where d.provider_id = old.provider_id
      and d.product_key = public.provider_test_product_key(old.url)
    on conflict (provider_id, product_key) do nothing;
  end if;

  select c.canonical_category into v_category
  from public.category_for_test(new.provider_id, new.url,
    coalesce(nullif(new.source_section, ''), new.category)) c;
  if v_category is null then
    select p.slug into v_category from public.category_pages p
    where p.slug = new.canonical_category;
  end if;
  if v_category is null and tg_op = 'UPDATE' then
    select p.slug into v_category from public.category_pages p
    where p.slug = old.canonical_category;
  end if;

  new.canonical_category := coalesce(v_category, 'general-health');
  select p.label into new.category from public.category_pages p
  where p.slug = new.canonical_category;
  return new;
end;
$function$;
revoke all on function public.provider_tests_autoset_canonical() from public, anon, authenticated;

-- Every change of page or label leaves its old value behind.
create or replace function public.log_test_category_change()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  insert into public.product_change_log
    (provider_test_id, provider_id, change_type, old_value, new_value, changed_by)
  values (new.id::text, new.provider_id, 'category_changed',
    jsonb_build_object('canonical_category', old.canonical_category, 'category', old.category),
    jsonb_build_object('canonical_category', new.canonical_category, 'category', new.category),
    coalesce(nullif(current_setting('app.category_change_by', true), ''),
      auth.uid()::text, 'category rules'));
  return null;
end;
$function$;
revoke all on function public.log_test_category_change() from public, anon, authenticated;

drop trigger if exists provider_tests_log_category_change on public.provider_tests;
create trigger provider_tests_log_category_change
  after update on public.provider_tests
  for each row
  when (old.canonical_category is distinct from new.canonical_category
    or old.category is distinct from new.category)
  execute function public.log_test_category_change();

-- The taxonomy links behind category_ids are worked out from the same words. Links the words no
-- longer give (blood grouping under sexual health) are removed; hand-made ones are left alone.
create or replace function public.provider_tests_autoclassify_upd()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  resolved_ids uuid[];
begin
  if new.is_active is distinct from true then
    return new;
  end if;

  if new.test_name is not distinct from old.test_name
     and new.category is not distinct from old.category
     and new.source_section is not distinct from old.source_section
     and new.canonical_category is not distinct from old.canonical_category
     and new.is_active is not distinct from old.is_active then
    return new;
  end if;

  resolved_ids := public.resolve_categories_for_text(lower(concat_ws(' | ',
    new.test_name,
    coalesce(new.category, ''),
    coalesce(new.source_section, ''),
    coalesce(new.canonical_category, '')
  )));
  if array_length(resolved_ids, 1) is null then
    select array[id] into resolved_ids from public.categories where slug = 'general-health';
  end if;

  insert into public.category_test_mapping (category_id, provider_test_id, source, confidence)
  select cat_id, new.id, 'crawl', 0.7
  from unnest(resolved_ids) as cat_id
  on conflict do nothing;

  delete from public.category_test_mapping
  where provider_test_id = new.id and source = 'crawl' and category_id <> all (resolved_ids);

  return new;
end;
$function$;
revoke all on function public.provider_tests_autoclassify_upd() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. A changed rule or decision corrects the tests it governs, in the same transaction.
-- The update writes nothing new: it makes the trigger above decide again.

create or replace function public.apply_category_rule_change()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  update public.provider_tests t
  set source_section = t.source_section
  where ((t.provider_id = new.provider_id
        and public.category_section_key(coalesce(nullif(t.source_section, ''), t.category)) = new.source_section)
      or (t.provider_id = old.provider_id
        and public.category_section_key(coalesce(nullif(t.source_section, ''), t.category)) = old.source_section))
    and not exists (
      select 1 from public.test_category_decisions d
      where d.provider_id = t.provider_id
        and d.product_key = public.provider_test_product_key(t.url));
  return null;
end;
$function$;
revoke all on function public.apply_category_rule_change() from public, anon, authenticated;

drop trigger if exists apply_category_rule_change on public.provider_section_category_map;
create trigger apply_category_rule_change
  after insert or delete or update of provider_id, source_section, canonical_category
  on public.provider_section_category_map
  for each row execute function public.apply_category_rule_change();

create or replace function public.apply_category_decision_change()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  update public.provider_tests t
  set source_section = t.source_section
  where (t.provider_id = new.provider_id
      and public.provider_test_product_key(t.url) = new.product_key)
    or (t.provider_id = old.provider_id
      and public.provider_test_product_key(t.url) = old.product_key);
  return null;
end;
$function$;
revoke all on function public.apply_category_decision_change() from public, anon, authenticated;

-- Depth 0 only: a decision copied by the provider_tests trigger (a moved product) belongs to the
-- row that trigger is already deciding.
drop trigger if exists apply_category_decision_change on public.test_category_decisions;
create trigger apply_category_decision_change
  after insert or delete or update on public.test_category_decisions
  for each row when (pg_trigger_depth() = 0)
  execute function public.apply_category_decision_change();

-- ---------------------------------------------------------------------------------------------
-- 4. Put every listed test on its page, then make that the only possible state.

do $$ begin
  perform set_config('app.category_change_by', 'category review 29/12/2026', true);
end $$;
update public.provider_tests t
set source_section = t.source_section
where t.is_active
  or (t.canonical_category is not null
    and not exists (select 1 from public.category_pages p where p.slug = t.canonical_category));
do $$ begin
  perform set_config('app.category_change_by', '', true);
end $$;

alter table public.provider_tests
  drop constraint if exists provider_tests_category_page,
  drop constraint if exists provider_tests_listed_with_category;
alter table public.provider_tests
  add constraint provider_tests_category_page
    foreign key (canonical_category) references public.category_pages (slug),
  add constraint provider_tests_listed_with_category
    check (not is_active or canonical_category is not null);

-- ---------------------------------------------------------------------------------------------
-- 5. What Crux Control calls. Each checks the admin role and two-step sign-in itself.

create or replace function public.admin_category_review(p_search text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_search text := nullif(lower(btrim(p_search)), '');
  v_result jsonb;
begin
  if public.has_role(auth.uid(), 'admin') is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;

  with tests as (
    select t.id, t.provider_id, t.test_name, t.url, t.source_section, t.created_at,
      t.canonical_category as current,
      coalesce(c.canonical_category, t.canonical_category) as proposed,
      coalesce(c.decided_by, 'none') as decided_by,
      coalesce(c.reason, 'No rule matches: nobody has placed this test yet') as reason
    from public.provider_tests t
    left join lateral public.category_for_test(t.provider_id, t.url,
      coalesce(nullif(t.source_section, ''), t.category)) c on true
    where t.is_active
  ), open as (
    select * from tests
    where decided_by <> 'confirmed' or proposed is distinct from current
  ), picked as (
    select * from tests
    where v_search is not null
      and position(v_search in lower(test_name || ' ' || provider_id)) > 0
    union
    select * from open where v_search is null
  )
  select jsonb_build_object(
    'checked', (select count(*) from tests),
    'open', (select count(*) from open),
    'matching', (select count(*) from picked),
    'pages', (select coalesce(jsonb_agg(jsonb_build_object(
        'slug', p.slug, 'label', p.label, 'page_path', p.page_path) order by p.label), '[]'::jsonb)
      from public.category_pages p),
    'tests', (select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc, r.test_name), '[]'::jsonb)
      from (select * from picked order by created_at desc, test_name limit 200) r)
  ) into v_result;
  return v_result;
end;
$function$;
comment on function public.admin_category_review(text) is
  'Listed tests whose page is not confirmed or does not match the rules; with a search, any listed test. Reads only.';
revoke all on function public.admin_category_review(text) from public, anon;
grant execute on function public.admin_category_review(text) to authenticated;

create or replace function public.admin_confirm_test_categories(p_changes jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_uid uuid := auth.uid();
  v_change jsonb;
  v_test record;
  v_key text;
  v_to text;
  v_problem text;
  v_results jsonb := '[]'::jsonb;
  v_changed integer := 0;
begin
  if public.has_role(v_uid, 'admin') is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;
  if jsonb_typeof(p_changes) is distinct from 'array'
    or jsonb_array_length(p_changes) not between 1 and 200 then
    raise exception 'Choose between 1 and 200 tests' using errcode = '22023';
  end if;

  for v_change in select value from jsonb_array_elements(p_changes) loop
    v_to := v_change ->> 'to';
    select t.id, t.provider_id, t.test_name, t.url, t.is_active, t.canonical_category
      into v_test
      from public.provider_tests t
      where t.id = (v_change ->> 'id')::uuid
      for update;
    v_key := public.provider_test_product_key(v_test.url);
    v_problem := case
      when v_test.is_active is distinct from true then 'This test is no longer listed.'
      when v_test.canonical_category is distinct from (v_change ->> 'from')
        then 'Its page changed after you opened this list. Check again.'
      when not exists (select 1 from public.category_pages p where p.slug = v_to)
        then 'No page lists that category.'
      when v_key is null then 'This test has no web address, so its page cannot be confirmed.'
    end;

    if v_problem is null then
      insert into public.test_category_decisions
        (provider_id, product_key, canonical_category, reason, test_name, decided_by, decided_at)
      values (v_test.provider_id, v_key, v_to, 'Confirmed in Crux Control', v_test.test_name, v_uid, now())
      on conflict (provider_id, product_key) do update
        set canonical_category = excluded.canonical_category, reason = excluded.reason,
          test_name = excluded.test_name, decided_by = excluded.decided_by,
          decided_at = excluded.decided_at;
      insert into public.admin_activity_log
        (admin_user_id, action, resource_type, resource_id, resource_name, old_value, new_value, success)
      values (v_uid, 'test_category_confirmed', 'provider_test', v_test.id::text, v_test.test_name,
        jsonb_build_object('canonical_category', v_test.canonical_category),
        jsonb_build_object('canonical_category', v_to), true);
      v_changed := v_changed + 1;
    end if;
    v_results := v_results || jsonb_build_object('id', v_change ->> 'id',
      'test_name', v_test.test_name, 'to', v_to, 'ok', v_problem is null, 'problem', v_problem);
  end loop;
  return jsonb_build_object('confirmed', v_changed,
    'refused', jsonb_array_length(p_changes) - v_changed, 'results', v_results);
end;
$function$;
comment on function public.admin_confirm_test_categories(jsonb) is
  'Confirms the page of each test in [{id, from, to}]. A row whose page is no longer "from" is refused, not overwritten.';
revoke all on function public.admin_confirm_test_categories(jsonb) from public, anon;
grant execute on function public.admin_confirm_test_categories(jsonb) to authenticated;

create or replace function public.admin_set_category_rule(p_provider_id text, p_source_section text, p_category text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_uid uuid := auth.uid();
  v_section text := public.category_section_key(p_source_section);
  v_old text;
  v_moved integer;
begin
  if public.has_role(v_uid, 'admin') is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;
  if public.is_listed_provider(p_provider_id) is distinct from true then
    raise exception 'Unknown provider: %', p_provider_id using errcode = '22023';
  end if;
  if v_section is null then
    raise exception 'The section is empty' using errcode = '22023';
  end if;
  if not exists (select 1 from public.category_pages p where p.slug = p_category) then
    raise exception 'No page lists the category "%"', p_category using errcode = '22023';
  end if;

  select m.canonical_category into v_old from public.provider_section_category_map m
  where m.provider_id = p_provider_id and m.source_section = v_section;
  -- Counted before the rule is saved: these are the tests the save will move.
  select count(*) into v_moved
  from public.provider_tests t
  where t.is_active and t.provider_id = p_provider_id
    and public.category_section_key(coalesce(nullif(t.source_section, ''), t.category)) = v_section
    and t.canonical_category is distinct from p_category
    and not exists (select 1 from public.test_category_decisions d
      where d.provider_id = t.provider_id
        and d.product_key = public.provider_test_product_key(t.url));

  insert into public.provider_section_category_map
    (provider_id, source_section, canonical_category, needs_review)
  values (p_provider_id, v_section, p_category, false)
  on conflict (provider_id, source_section) do update
    set canonical_category = excluded.canonical_category, needs_review = false;
  insert into public.admin_activity_log
    (admin_user_id, action, resource_type, resource_id, resource_name, old_value, new_value, success)
  values (v_uid, 'category_rule_saved', 'category_rule', p_provider_id || '/' || v_section,
    p_provider_id || ' / ' || v_section,
    case when v_old is null then null else jsonb_build_object('canonical_category', v_old) end,
    jsonb_build_object('canonical_category', p_category, 'tests_moved', v_moved), true);
  return jsonb_build_object('provider_id', p_provider_id, 'source_section', v_section,
    'canonical_category', p_category, 'tests_moved', v_moved);
end;
$function$;
comment on function public.admin_set_category_rule(text, text, text) is
  'Saves one section rule. The tests it governs move at once; a test with a confirmed page does not.';
revoke all on function public.admin_set_category_rule(text, text, text) from public, anon;
grant execute on function public.admin_set_category_rule(text, text, text) to authenticated;
