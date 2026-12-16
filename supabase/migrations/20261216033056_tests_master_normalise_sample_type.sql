-- Restored verbatim from supabase_migrations.schema_migrations (version 20261216033056, name tests_master_normalise_sample_type).
-- md5 of the recorded statements: 1c1f5b2d9cd99a74072c2d339fdd4848
-- Production already records this version as applied, so the migration runner never
-- re-runs it there. It runs only when a database is built from scratch (preview
-- branches, local development). See docs/MIGRATION_RECONCILIATION.md.

-- tests_master holds one canonical sample type per test, but provider feeds send free
-- text such as "Blood", "Venous blood" and "Finger-prick or venous". promote-provider-tests
-- passes that text straight through, so every new canonical test failed the check
-- constraint (about 650 failed inserts a day). Normalise at the table so every writer
-- gets the same vocabulary. The first sample named wins. Text naming no known sample
-- becomes null, which the constraint allows, instead of failing the insert.
-- "nail" joins the vocabulary because live provider data includes nail clipping tests.
alter table public.tests_master drop constraint tests_master_sample_type_check;
alter table public.tests_master add constraint tests_master_sample_type_check
  check (sample_type = any (array['blood', 'urine', 'saliva', 'swab', 'stool', 'hair', 'nail']));

create or replace function private.tests_master_normalise_sample_type()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_raw text := lower(new.sample_type);
  v_kind text;
begin
  if v_raw is null then
    return new;
  end if;
  select k.kind into v_kind
  from (values
    ('blood', 'blood'), ('blood', 'venous'), ('blood', 'capillary'), ('blood', 'finger'),
    ('blood', 'quickdraw'), ('blood', 'serum'), ('blood', 'plasma'),
    ('urine', 'urine'),
    ('saliva', 'saliva'),
    ('swab', 'swab'), ('swab', 'buccal'), ('swab', 'cheek'),
    ('stool', 'stool'), ('stool', 'faecal'), ('stool', 'fecal'),
    ('hair', 'hair'),
    ('nail', 'nail')
  ) as k(kind, keyword)
  where strpos(v_raw, k.keyword) > 0
  order by strpos(v_raw, k.keyword)
  limit 1;
  new.sample_type := v_kind;
  return new;
end;
$$;

comment on function private.tests_master_normalise_sample_type() is
  'Maps free-text provider sample types to the tests_master vocabulary. First sample named wins; unknown text becomes null.';

drop trigger if exists tests_master_normalise_sample_type on public.tests_master;
create trigger tests_master_normalise_sample_type
  before insert or update of sample_type on public.tests_master
  for each row execute function private.tests_master_normalise_sample_type();
