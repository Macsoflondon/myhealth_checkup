-- Biomarker lists that did not match the provider's own page (fault 3 of the
-- audit of 28 December 2026).
--
-- London Health Company: four tests on the site listed markers the provider
-- does not test, or left some out. Nothing had ever compared its stored lists
-- with its pages. The sync now does that on every run and reports a
-- difference; it never overwrites a list, so these are corrected here.
-- Goodbody Clinic and London Medical Laboratory: two switched-off tests that
-- the next sync brings back held a short or generic list.
--
-- Each list is the provider's own, read from its product feed or page on 28
-- and 29 December 2026, in names the biomarker library knows (all but the NAD+
-- to NADH ratio). The six-hourly refresh_provider_test_biomarkers job links
-- them afterwards. No locked biomarker table is touched here.
--
-- Data only. A row changes only while it still holds the wrong list, so this
-- is safe to run twice and does nothing on a copy without these rows. The old
-- list and count are kept in product_change_log ('biomarkers_corrected').
with corrections (id, held, correct) as (
  values
    -- PSA (Prostate-Specific Antigen) Blood Test. Lab Analysis, Available Across the UK: the page tests total PSA only.
    ('21bae3dd-ded2-4c54-861e-163c8e1f2e75'::uuid,
      '["Total PSA","Free PSA","Ratio of free to total PSA"]'::jsonb,
      '["Total PSA"]'::jsonb),
    -- Kidney Function Blood Test Kit (5 Parameters): the page lists five, without magnesium.
    ('960316a0-0163-41b9-85cd-ecf9dab17e01'::uuid,
      '["Creatinine","Urea","Uric acid","Albumin","Calcium","Magnesium"]'::jsonb,
      '["Creatinine","Urea","Uric acid","Albumin","Calcium"]'::jsonb),
    -- Cholesterol blood test (Cholesterol, LDL, HDL, Triglycerides): the page lists six.
    ('8d14e075-f049-4caf-9ab2-a4f2e05729f9'::uuid,
      '["Total cholesterol","LDL cholesterol","HDL cholesterol","Triglycerides"]'::jsonb,
      '["Total cholesterol","LDL cholesterol","HDL cholesterol","Triglycerides","Non-HDL cholesterol","Cholesterol:HDL ratio"]'::jsonb),
    -- Essential Health MOT (16 Biomarkers): the page lists 16, without amylase.
    ('ac5ef97f-c614-4a6b-b351-cde20ff5e536'::uuid,
      '["Total Cholesterol","LDL Cholesterol","HDL Cholesterol","Triglycerides","AST","ALT","GGT","Total Bilirubin","Urea","Creatinine","Uric Acid","High-Sensitivity CRP","Amylase","Calcium","Albumin","Globulin","Total Protein"]'::jsonb,
      '["Total Cholesterol","LDL Cholesterol","HDL Cholesterol","Triglycerides","AST","ALT","GGT","Total Bilirubin","Urea","Creatinine","Uric Acid","High-Sensitivity CRP","Calcium","Albumin","Globulin","Total Protein"]'::jsonb),
    -- NAD Blood Test: switched off today, comes back with the next sync. The page lists three.
    ('0d4a1a3d-19f8-47fa-bddb-b77aa0ee393e'::uuid,
      '["NAD","NADH"]'::jsonb,
      '["NAD+","NADH","NAD+ to NADH ratio"]'::jsonb),
    -- Female Hair Loss Advanced: switched off today, comes back with the next sync. The page lists 39, ours held 12 headings.
    ('fb941f89-e133-4ffd-9b13-22ab5879e65a'::uuid,
      '["Iron","Vitamin D","Thyroid function","Reproductive hormones","Full blood count","Liver Function","Hormones","Kidney Function","Iron Studies","Vitamins","Thyroid","Minerals"]'::jsonb,
      '["Alanine Transaminase","Albumin","Alkaline Phosphatase","Aspartate Aminotransferase","Gamma Glutamyl Transferase","Globulin","Total Bilirubin","Total Protein","Cortisol","DHEA-Sulphate","Follicle Stimulating Hormone","Free Androgen Index","Free Testosterone Calculation","Luteinizing Hormone","Oestradiol (E2)","Progesterone","Prolactin","Sex Hormone Binding Globulin","Testosterone","Creatinine","Urea","estimated Glomerular Filtration Rate (eGFR)","Ferritin","Folate","Vitamin B12","Vitamin D (25-OH)","Free T4 (thyroxine)","Thyroid Stimulating Hormone","Haematocrit","Haemoglobin","Mean Cell Haemoglobin Concentration","Mean Cell Haemoglobin","Mean Cell Volume (MCV)","Mean Platelet Volume","Platelet Count","Red Cell Count","Red Cell Distribution Width","White Cell Count","Zinc (Serum)"]'::jsonb)
), before as (
  select t.id, t.provider_id, t.url, t.biomarker_count, c.held, c.correct
  from corrections c
  join public.provider_tests t on t.id = c.id and t.biomarkers_list = c.held
), changed as (
  update public.provider_tests t
  set biomarkers_list = b.correct,
      biomarker_count = jsonb_array_length(b.correct),
      biomarkers_not_stated = false
  from before b
  where t.id = b.id
  returning t.id
)
insert into public.product_change_log
  (provider_test_id, provider_id, change_type, old_value, new_value, changed_by)
select b.id::text, b.provider_id, 'biomarkers_corrected',
       jsonb_build_object('biomarkers_list', b.held, 'biomarker_count', b.biomarker_count),
       jsonb_build_object('biomarkers_list', b.correct,
                          'biomarker_count', jsonb_array_length(b.correct)),
       'migration_20261229140000'
from before b
join changed using (id);
