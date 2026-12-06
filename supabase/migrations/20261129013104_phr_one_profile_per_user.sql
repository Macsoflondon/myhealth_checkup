-- My Health Record, migration A4: one self profile per account.
--
-- WHY
--   The governance pack limits the record to adults keeping their own results.
--   health_profiles allowed several profiles per account, a relationship other
--   than self, and stored date of birth, sex at birth and gender identity. The
--   record needs none of these: each report carries its own reference ranges,
--   and gender identity is outside the data rules.
--   health_profiles also had no foreign key to auth.users, so deleting an
--   account would have left its health profile, documents, reports and
--   observations behind. The key now cascades.
--   The table was empty when this ran.
--
-- ROLLBACK
--   alter table public.health_profiles
--     drop constraint health_profiles_user_id_fkey,
--     drop constraint health_profiles_self_only,
--     add column date_of_birth date, add column sex_at_birth text,
--     add column gender_identity text;
--   drop index public.health_profiles_one_per_user;

do $$
begin
  if exists (select 1 from public.health_profiles) then
    raise exception 'A4 expects public.health_profiles to be empty.';
  end if;
end $$;

alter table public.health_profiles
  drop column if exists date_of_birth,
  drop column if exists sex_at_birth,
  drop column if exists gender_identity;

alter table public.health_profiles
  add constraint health_profiles_self_only check (relationship = 'self' and is_primary);

alter table public.health_profiles
  add constraint health_profiles_user_id_fkey
  foreign key (user_id) references auth.users (id) on delete cascade;

create unique index if not exists health_profiles_one_per_user
  on public.health_profiles (user_id);
