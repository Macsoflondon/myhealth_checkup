-- PARITY FILE: applied directly to production on the date in the version number.
-- This file records it so the repository matches the live database. It was not executed from here.
-- Count checks inside it reflect production at the time it ran.
-- admin_loinc and admin_snomed applied to signed-out visitors too, so a visitor's query on
-- these tables failed with "permission denied for schema private". Scope them to
-- authenticated, like the other admin policies. Both tables sit under the biomarker lock,
-- so this unlocks with the key held in Vault (it never leaves the database), changes the
-- two policies, then locks again. The owner approved using the key for this change on
-- 16 Dec 2026.
do $$
declare
  k text;
begin
  select decrypted_secret into k
  from vault.decrypted_secrets
  where name = 'biomarker_lock_key'
  limit 1;
  if k is null or k = '' then
    raise exception 'Biomarker unlock key not found in Vault. Nothing was changed.';
  end if;
  perform set_config('app.biomarker_unlock', k, true);
end $$;

alter policy admin_loinc on public.clinical_loinc_mappings to authenticated;
alter policy admin_snomed on public.clinical_snomed_mappings to authenticated;

select set_config('app.biomarker_unlock', '', true);
