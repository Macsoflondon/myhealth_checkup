-- A test keeps its page address and leaves a record when its provider renames it
-- (LEAD-14).
--
-- WHY
--   The price syncs never refreshed a stored name. On 31/12/2026, 15 listed tests
--   had another name in their provider's own feed (London Health Company 14,
--   Goodbody Clinic 1). The syncs now follow a rename. Our page address for a test
--   holds the row's id, which never changes, but a link made from the old name
--   (/provider/x/tests/essential-health-mot-16-biomarkers) is found by the name.
--
-- WHAT
--   1. provider_tests.earlier_slugs: the address form of each name the test had.
--      The test page looks there when no current name fits (testSlugLookup.ts).
--   2. A trigger fills it whenever a name changes, whoever changes it.
--   3. A trigger writes the old and the new name to product_change_log as
--      "name_changed", the way a changed price or category is recorded.
--
-- LIVE DATA
--   No row changes when this runs: the column starts empty. The next sync cycle
--   renames about 25 listed tests, one log row each.
--
-- UNDO
--   drop trigger if exists provider_tests_keep_earlier_slug on public.provider_tests;
--   drop trigger if exists provider_tests_log_name_change on public.provider_tests;
--   drop function if exists public.keep_earlier_test_slug();
--   drop function if exists public.log_test_name_change();
--   drop function if exists private.test_name_slug(text);
--   alter table public.provider_tests drop column if exists earlier_slugs;

create schema if not exists private;

alter table public.provider_tests
  add column if not exists earlier_slugs text[] not null default '{}';
comment on column public.provider_tests.earlier_slugs is
  'The address form of each name this test had before. A trigger fills it, so a link made from an old name still opens the test.';

-- The same rule as generateTestSlug() in src/utils/testSlugLookup.ts.
create or replace function private.test_name_slug(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.btrim(
    pg_catalog.regexp_replace(pg_catalog.lower(coalesce(p_name, '')), '[^a-z0-9]+', '-', 'g'), '-')
$$;
revoke all on function private.test_name_slug(text) from public, anon, authenticated, service_role;

create or replace function public.keep_earlier_test_slug()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old text := private.test_name_slug(old.test_name);
  v_new text := private.test_name_slug(new.test_name);
begin
  -- A name that comes back is the current one again, not an earlier one.
  new.earlier_slugs := array_remove(new.earlier_slugs, v_new);
  if v_old <> '' and v_old <> v_new and not v_old = any (new.earlier_slugs) then
    new.earlier_slugs := new.earlier_slugs || v_old;
  end if;
  return new;
end;
$$;
revoke all on function public.keep_earlier_test_slug() from public, anon, authenticated;

drop trigger if exists provider_tests_keep_earlier_slug on public.provider_tests;
create trigger provider_tests_keep_earlier_slug
  before update of test_name on public.provider_tests
  for each row when (old.test_name is distinct from new.test_name)
  execute function public.keep_earlier_test_slug();

create or replace function public.log_test_name_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.product_change_log
    (provider_test_id, provider_id, change_type, old_value, new_value, changed_by)
  values (new.id::text, new.provider_id, 'name_changed',
    jsonb_build_object('test_name', old.test_name),
    jsonb_build_object('test_name', new.test_name, 'url', new.url),
    -- A signed-in admin, or else a price sync or a scheduled job.
    coalesce(auth.uid()::text, 'automatic'));
  return null;
end;
$$;
revoke all on function public.log_test_name_change() from public, anon, authenticated;

drop trigger if exists provider_tests_log_name_change on public.provider_tests;
create trigger provider_tests_log_name_change
  after update of test_name on public.provider_tests
  for each row when (old.test_name is distinct from new.test_name)
  execute function public.log_test_name_change();
