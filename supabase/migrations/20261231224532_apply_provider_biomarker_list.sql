-- Using a provider's biomarker list and logging the old one happen together.
--
-- WHY (CAT-13)
--   The site changed provider_tests.biomarkers_list first and wrote the change
--   log row afterwards. If the log row failed, the old list was lost and the
--   page still said the change log kept it. No admin had used it by 30/12/2026
--   (0 rows with action biomarker_list_applied).
--
-- WHAT
--   admin_apply_biomarker_list(run, test, updated_at) takes the provider's list
--   from the sync run itself, never from the caller, replaces the test's list
--   and writes the log row in one transaction. Either both are stored or
--   neither is. Admin role and two-step sign-in, checked here.
--
-- LIVE DATA
--   Nothing changes when this runs.
--
-- ROLLBACK
--   drop function if exists public.admin_apply_biomarker_list(uuid, uuid, timestamptz);

create or replace function public.admin_apply_biomarker_list(
  p_run_id uuid,
  p_test_id uuid,
  p_updated_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_test record;
  v_list jsonb;
begin
  if public.has_role(v_uid, 'admin') is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;

  select t.id, t.provider_id, t.test_name, t.biomarkers_list, t.biomarker_count, t.biomarker_count_qualifier, t.updated_at
    into v_test
    from public.provider_tests t
    where t.id = p_test_id and t.is_active
    for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_listed');
  end if;
  if v_test.updated_at is distinct from p_updated_at then
    return jsonb_build_object('ok', false, 'reason', 'changed');
  end if;

  select i.item -> 'provider' into v_list
    from public.scrape_runs r
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(r.metadata -> 'review_items') = 'array'
        then r.metadata -> 'review_items' else '[]'::jsonb end
    ) with ordinality as i(item, n)
    where r.id = p_run_id and r.provider_id = v_test.provider_id
      and i.item ->> 'kind' = 'biomarkers' and i.item ->> 'test_id' = p_test_id::text
    order by i.n
    limit 1;
  if v_list is null or jsonb_typeof(v_list) <> 'array' or jsonb_array_length(v_list) = 0
    or exists (select 1 from jsonb_array_elements(v_list) e where jsonb_typeof(e) <> 'string') then
    return jsonb_build_object('ok', false, 'reason', 'no_list');
  end if;

  update public.provider_tests t
    set biomarkers_list = v_list,
        biomarker_count = jsonb_array_length(v_list),
        -- "up to" or "over" belongs to the number the provider states, not to
        -- our count of the names. The column comes with 20261231224540.
        biomarker_count_qualifier = null,
        biomarkers_not_stated = false
    where t.id = p_test_id
    -- The list as stored: a trigger takes known page labels out of it.
    returning t.biomarkers_list into v_list;

  insert into public.admin_activity_log
    (admin_user_id, action, resource_type, resource_id, resource_name, old_value, new_value, success)
  values (v_uid, 'biomarker_list_applied', 'provider_tests', p_test_id::text, v_test.test_name,
    jsonb_build_object('biomarkers_list', v_test.biomarkers_list, 'biomarker_count', v_test.biomarker_count,
      'biomarker_count_qualifier', v_test.biomarker_count_qualifier),
    jsonb_build_object('biomarkers_list', v_list, 'scrape_run_id', p_run_id), true);

  return jsonb_build_object('ok', true, 'test_name', v_test.test_name, 'biomarkers', jsonb_array_length(v_list));
end;
$$;

comment on function public.admin_apply_biomarker_list(uuid, uuid, timestamptz) is
  'Replaces one listed test''s biomarker list with the one a price sync read from the provider, and logs the old list in the same transaction. Admin and two-step sign-in.';
revoke all on function public.admin_apply_biomarker_list(uuid, uuid, timestamptz) from public, anon;
grant execute on function public.admin_apply_biomarker_list(uuid, uuid, timestamptz) to authenticated, service_role;
