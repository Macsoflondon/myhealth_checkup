-- An excluded product stays out when its provider renames or moves it
-- (edge-sync-9).
--
-- What changes:
--   1. public.provider_test_exclusions gains name_key (the product's full name,
--      in the form the syncs compare names in) and name_words (words that
--      together name it, whatever else the title says). Both are filled for the
--      five Randox products the owner removed on 25/10/2026.
--   2. public.block_excluded_provider_tests() refuses a new row by address, by
--      name_key or by name_words. Until now only the address counted, so a
--      product with a new address and a new name could return.
--   3. The trigger also runs on an update. Switching an excluded product on, or
--      giving a listed test its address or name, is refused with an error. An
--      insert is still skipped without one, which the syncs read as "excluded".
--
-- On live data: five rows of provider_test_exclusions get two values each. No
-- row of provider_tests changes. Read on 31/12/2026: the five products each have
-- one hidden row, none is listed, and none of the 44 listed Randox tests matches
-- a key or a set of words below.
--
-- Undo: run block_excluded_provider_tests() and its trigger from 20261026124821
-- again, then drop the two columns and public.provider_test_name_key(text).
alter table public.provider_test_exclusions
  add column if not exists name_key text,
  add column if not exists name_words text[] not null default '{}';
comment on column public.provider_test_exclusions.name_key is
  'The product''s name as provider_test_name_key() writes it. A test with this name is refused at any address.';
comment on column public.provider_test_exclusions.name_words is
  'Lower-case words that together name the product. A test whose name holds all of them is refused. Empty: not used.';

-- The same rule as sameNameKey() in supabase/functions/_shared/scrape/listing-rules.ts.
create or replace function public.provider_test_name_key(p_name text)
returns text
language sql
immutable
set search_path to ''
as $$
  select btrim(regexp_replace(
    replace(regexp_replace(lower(coalesce(p_name, '')), '[™®©]', '', 'g'), '&', ' and '),
    '[^[:alnum:]+]+', ' ', 'g'))
$$;
revoke all on function public.provider_test_name_key(text) from public, anon;
grant execute on function public.provider_test_name_key(text) to authenticated, service_role;

update public.provider_test_exclusions e
   set name_key = v.name_key, name_words = v.name_words
  from (values
    ('clinic/ecg', 'ecg test', array['ecg']),
    ('clinic/mole-scanning', 'mole screening', array['mole']),
    ('clinic/h-pylori-test', 'h pylori breath test', array['pylori', 'breath']),
    ('clinic/phlebotomy-course', 'level 3 award in introduction to phlebotomy course', array['phlebotomy']),
    ('clinic/uti-test', 'uti test', array['uti'])
  ) v(product_path, name_key, name_words)
 where e.provider_id = 'randox' and e.product_path = v.product_path;

create or replace function public.block_excluded_provider_tests()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_name text := public.provider_test_name_key(new.test_name);
begin
  if tg_op = 'UPDATE' then
    -- A hidden row may stay stored. A listed one is judged again only when it is
    -- switched on or becomes another product.
    if new.is_active is not true
       or (old.is_active is true
           and new.provider_id is not distinct from old.provider_id
           and new.url is not distinct from old.url
           and new.test_name is not distinct from old.test_name) then
      return new;
    end if;
  end if;
  if exists (
    select 1 from public.provider_test_exclusions e
    where e.provider_id = new.provider_id
      and (e.product_path = public.provider_test_product_path(new.url)
           or e.name_key = v_name
           or (cardinality(e.name_words) > 0 and e.name_words <@ string_to_array(v_name, ' ')))
  ) then
    if tg_op = 'UPDATE' then
      raise exception 'This product is on the exclusion list, so it cannot be listed.'
        using errcode = 'check_violation';
    end if;
    return null;
  end if;
  return new;
end
$function$;
revoke all on function public.block_excluded_provider_tests() from public, anon, authenticated;
grant execute on function public.block_excluded_provider_tests() to service_role;

drop trigger if exists trg_block_excluded_provider_tests on public.provider_tests;
create trigger trg_block_excluded_provider_tests
  before insert or update of is_active, url, test_name, provider_id on public.provider_tests
  for each row execute function public.block_excluded_provider_tests();
