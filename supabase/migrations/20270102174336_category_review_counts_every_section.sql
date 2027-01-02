-- Category review: every section with no rule, and a search by provider name.
--
-- WHY (CAT-16)
--   Crux Control worked out "Sections with no rule" from the 200 tests this
--   function returns at most, and could say that every section has a rule while
--   an older test waited in one that has none. A search matched the provider's
--   id, so "Randox Health" found nothing (its id is randox).
--
-- WHAT
--   admin_category_review() also answers sections_without_rule, counted over
--   every open test, and searches the provider's name from provider_metadata.
--   Everything else is as it was.
--
-- LIVE DATA
--   Nothing changes: it only reads. 0 of 765 listed tests were open on
--   30/12/2026.
--
-- ROLLBACK
--   Run admin_category_review() from 20261229143100_category_rules_applied.sql again.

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
      and position(v_search in lower(test_name || ' ' || provider_id || ' ' || coalesce((
        select m.provider_name from public.provider_metadata m where m.slug = tests.provider_id), ''))) > 0
    union
    select * from open where v_search is null
  ), no_rule as (
    -- Over every open test, whatever was searched for and however many there are.
    select provider_id, source_section, count(*) as tests, min(test_name) as example
    from open
    where decided_by = 'none' and nullif(source_section, '') is not null
    group by provider_id, source_section
  )
  select jsonb_build_object(
    'checked', (select count(*) from tests),
    'open', (select count(*) from open),
    'matching', (select count(*) from picked),
    'sections_without_rule', (select coalesce(jsonb_agg(to_jsonb(n) order by n.tests desc, n.provider_id, n.source_section), '[]'::jsonb)
      from no_rule n),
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
