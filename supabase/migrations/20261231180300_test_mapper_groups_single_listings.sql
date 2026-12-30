-- The Test mapper groups listings that sit alone on their master test.
--
-- WHY (CAT-5, CAT-17)
--   The promotion job gives every listed test a master test, so a tool for tests
--   without one had nothing to do. On 30/12/2026, 597 of the 672 master tests in
--   use held a single listing and 75 held listings from two or more providers.
--
-- WHAT
--   provider_test_mapping.confirmed_test_id
--     Set when an admin chose this link, to the listing it was chosen for. The
--     promotion job keeps such a link before any other (match.ts).
--   admin_test_mapper_counts()
--     Counts for the page, by the database.
--   admin_set_test_master(test, from, to)
--     Moves one listed test to another master test. The new link, the end of the
--     old one and the change log row are one transaction. The new link copies
--     every detail of the old one, so the public listing does not change. It is
--     refused while a promotion run works, and when the page the admin read is
--     out of date. A move can be put back: the test's earlier master takes it
--     again even though no other provider is on it.
--
-- LIVE DATA
--   Nothing changes when this runs. The new column is empty on every row.
--
-- ROLLBACK
--   drop function if exists public.admin_set_test_master(uuid, uuid, uuid);
--   drop function if exists public.admin_test_mapper_counts();
--   alter table public.provider_test_mapping drop column if exists confirmed_test_id;

alter table public.provider_test_mapping
  add column if not exists confirmed_test_id uuid;
comment on column public.provider_test_mapping.confirmed_test_id is
  'The provider_tests row an admin put on this master test by hand. promote-provider-tests keeps the link while that test is listed. Null when the job chose it.';

create or replace function public.admin_test_mapper_counts()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_result jsonb;
begin
  if public.has_role(auth.uid(), 'admin') is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;

  with linked as (
    select m.test_master_id, count(distinct t.id) as tests
    from public.provider_test_mapping m
    join public.provider_tests t on t.id = m.provider_test_uuid and t.is_active
    where m.availability_status = 'available'
    group by m.test_master_id
  )
  select jsonb_build_object(
    'listed', (select count(*) from public.provider_tests t where t.is_active),
    'alone', (select count(*) from linked where tests = 1),
    'grouped', (select coalesce(sum(tests), 0) from linked where tests > 1),
    'unlinked', (select count(*) from public.provider_tests t where t.is_active and not exists (
      select 1 from public.provider_test_mapping m
      where m.provider_test_uuid = t.id and m.availability_status = 'available'))
  ) into v_result;
  return v_result;
end;
$$;

comment on function public.admin_test_mapper_counts() is
  'How many listed tests share a master test, sit alone on one, or have none. Admin and two-step sign-in.';
revoke all on function public.admin_test_mapper_counts() from public, anon;
grant execute on function public.admin_test_mapper_counts() to authenticated, service_role;

create or replace function public.admin_set_test_master(p_test_id uuid, p_from uuid, p_to uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_test record;
  v_old public.provider_test_mapping%rowtype;
  v_from_name text;
  v_to_name text;
  v_back boolean;
begin
  if public.has_role(v_uid, 'admin') is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;
  if p_test_id is null or p_from is null or p_to is null or p_from = p_to then
    raise exception 'Choose a different master test' using errcode = '22023';
  end if;

  -- A promotion run plans from what it read when it began, and would write the
  -- old link again. begin_promotion_run() takes the same lock.
  perform pg_advisory_xact_lock(hashtext('promote-provider-tests'));
  if exists (
    select 1 from public.scrape_run_log l
    where l.trigger_source = 'promote-provider-tests' and l.status = 'running'
      and l.started_at > now() - interval '7 minutes'
  ) then
    raise exception 'The promotion job is linking tests now. Try again in a few minutes' using errcode = '22023';
  end if;

  select t.id, t.provider_id, t.test_name into v_test
    from public.provider_tests t where t.id = p_test_id and t.is_active for update;
  if not found then
    raise exception 'This test is no longer listed' using errcode = '22023';
  end if;

  select m.* into v_old
    from public.provider_test_mapping m
    where m.provider_test_uuid = p_test_id and m.availability_status = 'available'
      and m.test_master_id = p_from
    for update;
  if not found or exists (
    select 1 from public.provider_test_mapping m
    where m.provider_test_uuid = p_test_id and m.availability_status = 'available' and m.id <> v_old.id
  ) then
    raise exception 'This test has moved since the page was read. Suggest matches again' using errcode = '22023';
  end if;

  select a.test_name into v_to_name from public.tests_master a where a.id = p_to and a.is_active for share;
  if not found then
    raise exception 'That master test is no longer in use' using errcode = '22023';
  end if;
  select a.test_name into v_from_name from public.tests_master a where a.id = p_from;

  if exists (
    select 1 from public.provider_test_mapping m
    join public.provider_tests t on t.id = m.provider_test_uuid and t.is_active
    where m.test_master_id = p_to and m.provider_id = v_test.provider_id
      and m.availability_status = 'available' and t.id <> p_test_id
  ) then
    raise exception 'Another test from this provider is on that master test' using errcode = '22023';
  end if;

  v_back := exists (
    select 1 from public.provider_test_mapping m
    where m.test_master_id = p_to and m.provider_test_uuid = p_test_id
  );
  if not v_back then
    if exists (
      select 1 from public.provider_test_mapping m
      join public.provider_tests t on t.id = m.provider_test_uuid and t.is_active
      where m.test_master_id = p_from and m.availability_status = 'available' and t.id <> p_test_id
    ) then
      raise exception 'This test shares its master test with another provider now' using errcode = '22023';
    end if;
    if not exists (
      select 1 from public.provider_test_mapping m
      join public.provider_tests t on t.id = m.provider_test_uuid and t.is_active
      where m.test_master_id = p_to and m.availability_status = 'available'
        and t.provider_id <> v_test.provider_id
    ) then
      raise exception 'No other provider lists a test on that master test' using errcode = '22023';
    end if;
  end if;

  insert into public.provider_test_mapping (
    test_master_id, provider_id, provider_test_id, provider_test_uuid, provider_test_name, provider_url,
    current_price, original_price, discount_percentage, availability_status, turnaround_time_days,
    sample_collection_method, accreditations, last_scraped_at, sample_type, collection_method,
    collection_fee_type, collection_fee_amount, clinical_review_type, clinical_review_fee,
    clinical_review_professional, policy_source_url, collection_fee_verification,
    clinical_review_verification, confirmed_test_id)
  values (
    p_to, v_old.provider_id, v_old.provider_test_id, p_test_id, v_old.provider_test_name, v_old.provider_url,
    v_old.current_price, v_old.original_price, v_old.discount_percentage, 'available', v_old.turnaround_time_days,
    v_old.sample_collection_method, v_old.accreditations, v_old.last_scraped_at, v_old.sample_type, v_old.collection_method,
    v_old.collection_fee_type, v_old.collection_fee_amount, v_old.clinical_review_type, v_old.clinical_review_fee,
    v_old.clinical_review_professional, v_old.policy_source_url, v_old.collection_fee_verification,
    v_old.clinical_review_verification, p_test_id)
  on conflict (test_master_id, provider_id) do update set
    provider_test_id = excluded.provider_test_id, provider_test_uuid = excluded.provider_test_uuid,
    provider_test_name = excluded.provider_test_name, provider_url = excluded.provider_url,
    current_price = excluded.current_price, original_price = excluded.original_price,
    discount_percentage = excluded.discount_percentage, availability_status = excluded.availability_status,
    turnaround_time_days = excluded.turnaround_time_days,
    sample_collection_method = excluded.sample_collection_method, accreditations = excluded.accreditations,
    last_scraped_at = excluded.last_scraped_at, sample_type = excluded.sample_type,
    collection_method = excluded.collection_method, collection_fee_type = excluded.collection_fee_type,
    collection_fee_amount = excluded.collection_fee_amount, clinical_review_type = excluded.clinical_review_type,
    clinical_review_fee = excluded.clinical_review_fee,
    clinical_review_professional = excluded.clinical_review_professional,
    policy_source_url = excluded.policy_source_url,
    collection_fee_verification = excluded.collection_fee_verification,
    clinical_review_verification = excluded.clinical_review_verification,
    confirmed_test_id = excluded.confirmed_test_id;

  update public.provider_test_mapping m
    set availability_status = 'discontinued'
    where m.id = v_old.id;
  -- An admin's newest choice is the only one that counts.
  update public.provider_test_mapping m
    set confirmed_test_id = null
    where m.confirmed_test_id = p_test_id and m.test_master_id <> p_to;

  insert into public.admin_activity_log
    (admin_user_id, action, resource_type, resource_id, resource_name, old_value, new_value, success)
  values (v_uid, 'test_master_changed', 'provider_tests', p_test_id::text, v_test.test_name,
    jsonb_build_object('test_master_id', p_from, 'master_test', v_from_name),
    jsonb_build_object('test_master_id', p_to, 'master_test', v_to_name, 'put_back', v_back), true);

  return jsonb_build_object('test_id', p_test_id, 'test_name', v_test.test_name,
    'from_master_id', p_from, 'to_master_id', p_to, 'master_name', v_to_name);
end;
$$;

comment on function public.admin_set_test_master(uuid, uuid, uuid) is
  'Moves one listed test to another master test, ends its old link and logs the change, in one transaction. Admin and two-step sign-in.';
revoke all on function public.admin_set_test_master(uuid, uuid, uuid) from public, anon;
grant execute on function public.admin_set_test_master(uuid, uuid, uuid) to authenticated, service_role;
