-- Backup codes: a session can no longer read a hash, and a new code is stored
-- as a salted, slow hash.
-- (Platform audit of 30/12/2026: cc-security-11.)
--
-- Why: on 30/12/2026 the policy "Users can view their own backup codes" and
-- the grant SELECT on every column let any signed-in session, also one that
-- had only passed the password step, read its code_hash values.
-- private.regenerate_mfa_backup_codes() stored encode(digest(code, 'sha256'),
-- 'hex') with no salt, for a 10-character code from 32 symbols (50 bits). A
-- stolen password was therefore enough to read the hashes, find a code offline
-- and redeem it, which removes two-step sign-in. No backup code existed
-- (count(*) = 0, and the table statistics showed no insert ever).
--
-- After this:
--   - A session reads id, user_id, used_at, created_at and hash_algorithm of
--     its own codes: enough to show that codes exist, which are used and
--     whether they are in the old format. Never the hash or the salt.
--   - A code is stored with the algorithm, the iteration count and its own
--     salt beside the hash. New codes are 'pbkdf2-sha256' with at least
--     210,000 iterations and a 16-byte salt, made in the mfa-recovery
--     function with WebCrypto. A row from before today is 'sha256' (the old
--     format): it still redeems, and is replaced when its owner next
--     regenerates codes.
--   - store_mfa_backup_codes() replaces one account's codes in one
--     transaction. Only the service role may call it: the function that
--     makes the codes checks the caller's two-step sign-in first.
--   - regenerate_mfa_backup_codes() no longer makes codes. It made the old
--     format, and it would keep doing so for anyone who called it directly.
--     It now raises, so a page published before this migration says that the
--     codes could not be created until the site is published again.
--
-- Live data: the table is empty, so no row is changed. Three columns are added.
--
-- Undo:
--   revoke select (id, user_id, used_at, created_at, hash_algorithm) on public.mfa_backup_codes from authenticated;
--   grant select on public.mfa_backup_codes to authenticated;
--   drop function public.store_mfa_backup_codes(uuid, jsonb);
--   alter table public.mfa_backup_codes drop constraint mfa_backup_codes_hash_format;
--   alter table public.mfa_backup_codes drop column hash_algorithm, drop column hash_iterations, drop column hash_salt;
--   and run the definition of private.regenerate_mfa_backup_codes() from
--   20260730114530_51840356-f7f9-4e90-be14-c6d0037206df.sql again.

alter table public.mfa_backup_codes
  add column if not exists hash_algorithm text not null default 'sha256',
  add column if not exists hash_iterations integer,
  add column if not exists hash_salt text;

comment on column public.mfa_backup_codes.hash_algorithm is
  'pbkdf2-sha256 for a code made since 31/12/2026. sha256 is the old format: unsalted, kept so that an issued code still redeems.';
comment on column public.mfa_backup_codes.hash_iterations is
  'PBKDF2 iterations used for this code. Stored per code so the count can be raised for new codes.';
comment on column public.mfa_backup_codes.hash_salt is
  'This code''s own 16-byte salt, in hex.';

alter table public.mfa_backup_codes drop constraint if exists mfa_backup_codes_hash_format;
alter table public.mfa_backup_codes add constraint mfa_backup_codes_hash_format check (
  (hash_algorithm = 'sha256' and hash_iterations is null and hash_salt is null)
  or (
    hash_algorithm = 'pbkdf2-sha256'
    and hash_iterations >= 210000
    and hash_salt ~ '^[0-9a-f]{32}$'
    and code_hash ~ '^[0-9a-f]{64}$'
  )
);

-- A session reads what the screen shows, never the hash or the salt.
revoke all on public.mfa_backup_codes from anon, authenticated;
grant select (id, user_id, used_at, created_at, hash_algorithm) on public.mfa_backup_codes to authenticated;

create or replace function public.store_mfa_backup_codes(p_user_id uuid, p_codes jsonb)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_stored integer;
begin
  if p_user_id is null then
    raise exception 'An account is required' using errcode = '22023';
  end if;
  if p_codes is null or jsonb_typeof(p_codes) <> 'array'
     or jsonb_array_length(p_codes) not between 1 and 20 then
    raise exception 'Between 1 and 20 codes are required' using errcode = '22023';
  end if;

  delete from public.mfa_backup_codes where user_id = p_user_id;

  -- The table's own check refuses a code that is not a salted slow hash.
  insert into public.mfa_backup_codes (user_id, code_hash, hash_algorithm, hash_iterations, hash_salt)
  select p_user_id, c ->> 'hash', 'pbkdf2-sha256', (c ->> 'iterations')::integer, c ->> 'salt'
  from jsonb_array_elements(p_codes) c;
  get diagnostics v_stored = row_count;
  return v_stored;
end;
$$;
comment on function public.store_mfa_backup_codes(uuid, jsonb) is
  'Replaces one account''s backup codes with a new set of salted slow hashes. Service role only: the mfa-recovery function checks two-step sign-in first.';
revoke all on function public.store_mfa_backup_codes(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.store_mfa_backup_codes(uuid, jsonb) to service_role;

-- The old way to make codes stored an unsalted hash. It stays, so that a call
-- gets a plain answer, and makes nothing.
create or replace function private.regenerate_mfa_backup_codes()
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'Backup codes are made by the mfa-recovery function since 31/12/2026'
    using errcode = '0A000';
end;
$$;
