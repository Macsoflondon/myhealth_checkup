-- REVIEW DRAFT, 28/12/2026. NOT APPLIED. Do not copy to supabase/migrations before approval:
-- the Supabase GitHub integration runs every new file there on the live database.
-- Reasons, evidence and apply order: docs/preview-sync-secret-review-2026-12-28.md
-- Test: scripts/sql-tests/run-sync-secret.sh
--
-- public.mhc_sync_secret() returned null when Vault has no mhc_sync_secret, so on a
-- preview copy the 16 scheduled sync jobs still called the live project, without the
-- secret. It now raises, like call_edge_with_service_role, so the job fails inside
-- the copy and nothing is sent. With the secret present the result is unchanged.
-- create or replace keeps the owner, the grants (postgres and service_role) and the
-- comment. The error names the Vault entry and never a value.

create or replace function public.mhc_sync_secret()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_secret text;
begin
  select s.decrypted_secret
    into v_secret
    from vault.decrypted_secrets s
   where s.name = 'mhc_sync_secret'
   order by s.created_at desc
   limit 1;

  if v_secret is null or btrim(v_secret) = '' then
    raise exception 'Missing Vault secret: mhc_sync_secret';
  end if;

  return v_secret;
end;
$$;

-- Rollback:
-- create or replace function public.mhc_sync_secret()
-- returns text language sql stable security definer set search_path = '' as $$
--   select s.decrypted_secret from vault.decrypted_secrets s
--    where s.name = 'mhc_sync_secret' order by s.created_at desc limit 1;
-- $$;
