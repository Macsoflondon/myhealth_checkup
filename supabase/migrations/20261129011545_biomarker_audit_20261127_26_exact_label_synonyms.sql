-- Restored verbatim from supabase_migrations.schema_migrations (version 20261129011545, name biomarker_audit_20261127_26_exact_label_synonyms).
-- md5 of the recorded statements: f2a16b10dce19949aaabe227e51d39b7
-- Production already records this version as applied, so the migration runner never
-- re-runs it there. It runs only when a database is built from scratch (preview
-- branches, local development). See docs/MIGRATION_RECONCILIATION.md.

do $$
declare k text; d text;
begin
  select decrypted_secret into k from vault.decrypted_secrets where name = 'biomarker_lock_key' limit 1;
  if k is null or k = '' then raise exception 'Biomarker unlock key unavailable; aborting'; end if;
  perform set_config('app.biomarker_unlock', k, true);
  d := pg_get_functiondef('bioaudit.fill(jsonb,jsonb,boolean)'::regprocedure);
  d := replace(d,
    'if bioaudit.norm(x) = '''' or bioaudit.norm(x) = bioaudit.norm(h.name)
         or exists (select 1 from unnest(coalesce(v_syn, ''{}''::text[])) s where bioaudit.norm(s) = bioaudit.norm(x)) then continue; end if;',
    'if bioaudit.norm(x) = '''' or lower(btrim(x)) = lower(btrim(h.name)) or lower(btrim(x)) = lower(btrim(coalesce(h.abbreviation, '''')))
         or exists (select 1 from unnest(coalesce(v_syn, ''{}''::text[])) s where lower(btrim(s)) = lower(btrim(x))) then continue; end if;');
  if position('lower(btrim(x)) = lower(btrim(h.name))' in d) = 0 then raise exception 'fill patch did not apply'; end if;
  execute d;
end $$;

select bioaudit.fill($j$[
{"n":"Albumin/Globulin (A/G) Ratio","sy":["A/G Ratio"]},
{"n":"LDH-1 Isoenzyme","sy":["LD-1"]},
{"n":"Reticulocytes","sy":["Reticulocytes #","Reticulocytes %"]},
{"n":"Beta Globulin","sy":["Beta – globulin"]},
{"n":"Appearance","sy":["Clarity"]}
]$j$::jsonb);

select public.refresh_provider_test_biomarkers_impl();
select set_config('app.biomarker_unlock', '', true);