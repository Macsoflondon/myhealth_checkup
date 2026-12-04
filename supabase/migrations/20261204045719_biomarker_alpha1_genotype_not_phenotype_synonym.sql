-- Biomarker audit follow-up: genotype is not a synonym of phenotype.
--
-- WHY
--   20261129010654 (23a) added "Alpha-1 antitrypsin genotype" as a synonym of
--   Alpha-1 Antitrypsin Phenotype. Phenotyping identifies the protein variant
--   in serum; genotyping is a separate DNA test of the SERPINA1 gene, usually
--   a follow-up to phenotyping. The synonym would let a provider's genotype
--   test match the phenotype entry, so comparisons would present a DNA test
--   as a protein assay. No provider label matched it when this ran, so no
--   provider_test_biomarkers rows needed relinking.
--
-- ROLLBACK
--   Append 'Alpha-1 antitrypsin genotype' to the synonyms of
--   Alpha-1 Antitrypsin Phenotype (with the biomarker unlock key set).

do $$
declare k text;
begin
  select decrypted_secret into k from vault.decrypted_secrets where name = 'biomarker_lock_key' limit 1;
  if k is null or k = '' then raise exception 'Biomarker unlock key unavailable; aborting'; end if;
  perform set_config('app.biomarker_unlock', k, true);
end $$;

update public.biomarker_hub
   set synonyms = array(
         select s from unnest(synonyms) s
         where lower(btrim(s)) <> 'alpha-1 antitrypsin genotype'),
       last_updated = now()
 where name = 'Alpha-1 Antitrypsin Phenotype'
   and exists (select 1 from unnest(synonyms) s
               where lower(btrim(s)) = 'alpha-1 antitrypsin genotype');

select set_config('app.biomarker_unlock', '', true);
