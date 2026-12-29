-- London Medical Laboratory biomarker lists that held panel headings.
--
-- The new comparison found 14 more tests with the fault corrected in
-- 20261228140000: our lists held headings such as "Liver Function" or
-- "Cholesterol profile" where the provider's page itemises every marker, so
-- the site showed 10 biomarkers for a test that measures 19, or 31 for 67.
--
-- Each list is the provider's own, read from its product page on 28 December
-- 2026, and adds up to the number of health indicators the page states. No
-- locked biomarker table is touched here.
--
-- Data only. A row changes only while it still holds the old list, so this is
-- safe to run twice and does nothing on a copy without these rows. The old
-- list and count are kept in product_change_log ('biomarkers_corrected').
with corrections (id, held, correct) as (
  values
    -- Cholesterol Lipid Profile: the page lists 7, ours held 6.
    ('869c10b8-5ff4-4b58-96bc-be87ae0f352e'::uuid,
      '["Total cholesterol","Triglycerides","HDL","LDL","Cholesterol ratios","Cholesterol percentages"]'::jsonb,
      '["Cholesterol - Total","HDL percentage","High-Density Lipoprotein (HDL) Cholesterol","Low Density Lipoprotein","Non-HDL-Cholesterol","Total Cholesterol : HDL Ratio","Triglyceride"]'::jsonb),
    -- Erectile Dysfunction Impotence Profile: the page lists 15, ours held 8.
    ('33bc8bd3-c716-4c2e-8ecb-0bbbba68887e'::uuid,
      '["Testosterone","SHBG","Prolactin","Thyroid Stimulating Hormone","Glucose","HbA1c","Cholesterol","Prostate Specific Antigen"]'::jsonb,
      '["Albumin","Cholesterol - Total","HDL percentage","High-Density Lipoprotein (HDL) Cholesterol","Low Density Lipoprotein","Non-HDL-Cholesterol","Total Cholesterol : HDL Ratio","Triglyceride","Free Testosterone Calculation","Prolactin","Sex Hormone Binding Globulin","Testosterone","HbA1c (Glycosylated Haemoglobin)","Prostate Specific Antigen","Thyroid Stimulating Hormone"]'::jsonb),
    -- General Health Profile: the page lists 19, ours held 10.
    ('f747ecaa-5633-4031-9627-8cf68661a7d9'::uuid,
      '["Liver Function","Kidney Function","Muscle Health","Bone Health","Iron","Diabetes (HbA1c)","Cholesterol profile","Calcium","Creatine kinase","Uric acid"]'::jsonb,
      '["Adjusted Calcium","Calcium","Alanine Transaminase","Albumin","Alkaline Phosphatase","Gamma Glutamyl Transferase","Total Bilirubin","Cholesterol - Total","High-Density Lipoprotein (HDL) Cholesterol","Low Density Lipoprotein","Non-HDL-Cholesterol","Total Cholesterol : HDL Ratio","Triglyceride","Creatinine","Urea","estimated Glomerular Filtration Rate (eGFR)","HbA1c (Glycosylated Haemoglobin)","Iron","Urate (Uric acid)"]'::jsonb),
    -- Heart Health Profile: the page lists 8, ours held 3.
    ('74d78b74-d14b-469b-b618-31eaeb3ffd09'::uuid,
      '["Cholesterol profile","HbA1c","CRP"]'::jsonb,
      '["Cholesterol - Total","High-Density Lipoprotein (HDL) Cholesterol","Low Density Lipoprotein","Non-HDL-Cholesterol","Total Cholesterol : HDL Ratio","Triglyceride","HbA1c (Glycosylated Haemoglobin)","High Sensitivity C-Reactive Protein"]'::jsonb),
    -- Iron Status Profile: the page lists 5, ours held 4.
    ('2239a17e-b979-4a56-a8b1-a6ccb9fd60f4'::uuid,
      '["Iron","Ferritin","Transferrin saturation","Total iron-binding capacity (TIBC)"]'::jsonb,
      '["Ferritin","Iron","Total Iron-Binding Capacity","Transferrin Saturation","Unsaturated Iron-Binding Capacity"]'::jsonb),
    -- Male Hair Loss Profile: the page lists 38, ours held 19.
    ('a28eb3e5-388c-4ab9-a1a2-a416215bf39d'::uuid,
      '["Testosterone","Free Testosterone","SHBG","FSH","LH","Prolactin","DHEA-S","Cortisol","Oestradiol","TSH","Free T4","Vitamin D","Vitamin B12","Folate","Zinc","Ferritin","Liver Function Test (LFT)","Renal Panel","Full Blood Count (FBC)"]'::jsonb,
      '["Alanine Transaminase","Albumin","Alkaline Phosphatase","Aspartate Aminotransferase","Gamma Glutamyl Transferase","Globulin","Total Bilirubin","Total Protein","Cortisol","DHEA-Sulphate","Follicle Stimulating Hormone","Free Androgen Index","Free Testosterone Calculation","Luteinizing Hormone","Oestradiol (E2)","Prolactin","Sex Hormone Binding Globulin","Testosterone","Creatinine","Urea","estimated Glomerular Filtration Rate (eGFR)","Ferritin","Folate","Vitamin B12","Vitamin D (25-OH)","Free T4 (thyroxine)","Thyroid Stimulating Hormone","Haematocrit","Haemoglobin","Mean Cell Haemoglobin Concentration","Mean Cell Haemoglobin","Mean Cell Volume (MCV)","Mean Platelet Volume","Platelet Count","Red Cell Count","Red Cell Distribution Width","White Cell Count","Zinc (Serum)"]'::jsonb),
    -- Male Hormone Profile: the page lists 10, ours held 9.
    ('d57259ab-dfaf-46bf-b07f-e36904d09c15'::uuid,
      '["testosterone","free testosterone","DHEAS","SHBG","FSH","LH","oestradiol","prolactin","free androgen index"]'::jsonb,
      '["Albumin","DHEA-Sulphate","Follicle Stimulating Hormone","Free Androgen Index","Free Testosterone Calculation","Luteinizing Hormone","Oestradiol (E2)","Prolactin","Sex Hormone Binding Globulin","Testosterone"]'::jsonb),
    -- Premier General Health Profile: the page lists 34, ours held 17.
    ('743ffd7d-90e9-4478-9bb0-ec8a6e19af20'::uuid,
      '["Full Blood Count","Haemoglobin","Red cells","White cells","Platelets","Liver function","Kidney function","Muscle health","Bone health","Iron levels","HbA1c","Diabetes","Cholesterol profile","Calcium","Creatine kinase","Uric acid","Gout"]'::jsonb,
      '["Adjusted Calcium","Calcium","Creatine Kinase","Alanine Transaminase","Albumin","Alkaline Phosphatase","Aspartate Aminotransferase","Gamma Glutamyl Transferase","Globulin","Total Bilirubin","Total Protein","Cholesterol - Total","High-Density Lipoprotein (HDL) Cholesterol","Low Density Lipoprotein","Total Cholesterol : HDL Ratio","Triglyceride","Creatinine","Urea","estimated Glomerular Filtration Rate (eGFR)","Haematocrit","Haemoglobin","Mean Cell Haemoglobin Concentration","Mean Cell Haemoglobin","Mean Cell Volume (MCV)","Mean Platelet Volume","Platelet Count","Red Cell Count","White Cell Count","HbA1c (Glycosylated Haemoglobin)","Iron","Total Iron-Binding Capacity","Transferrin Saturation","Unsaturated Iron-Binding Capacity","Urate (Uric acid)"]'::jsonb),
    -- Sports Fitness Profile: the page lists 40, ours held 13.
    ('8fe9e41b-87f1-4166-9899-98a106cd7d73'::uuid,
      '["Full blood count","Liver function profile","Kidney function profile","Cholesterol profile","Iron levels","Ferritin","Heart & Muscle Enzymes","Inflammation","Magnesium","Vitamin D","Vitamin B12","Testosterone","Uric acid"]'::jsonb,
      '["Adjusted Calcium","Calcium","Creatine Kinase","Alanine Transaminase","Albumin","Alkaline Phosphatase","Aspartate Aminotransferase","Gamma Glutamyl Transferase","Globulin","Total Bilirubin","Total Protein","Cholesterol - Total","HDL percentage","High-Density Lipoprotein (HDL) Cholesterol","Low Density Lipoprotein","Total Cholesterol : HDL Ratio","Triglyceride","Creatinine","Urea","estimated Glomerular Filtration Rate (eGFR)","Ferritin","Iron","Total Iron-Binding Capacity","Transferrin Saturation","Unsaturated Iron-Binding Capacity","Haematocrit","Haemoglobin","Mean Cell Haemoglobin Concentration","Mean Cell Haemoglobin","Mean Cell Volume (MCV)","Mean Platelet Volume","Platelet Count","Red Cell Count","Red Cell Distribution Width","White Cell Count","High Sensitivity C-Reactive Protein","Testosterone","Urate (Uric acid)","Vitamin B12","Vitamin D (25-OH)"]'::jsonb),
    -- Sports Hormone Profile: the page lists 19, ours held 16.
    ('a9c07812-2d23-4347-af91-97d3a210f838'::uuid,
      '["Liver function","Thyroid function","Testosterone","SHBG","DHEAS","LH","FSH","Oestradiol","Prolactin","TSH","FT4","Free Testosterone","Total Testosterone","Free Androgen Index","Luteinising Hormone","Follicle Stimulating Hormone"]'::jsonb,
      '["Alanine Transaminase","Albumin","Alkaline Phosphatase","Aspartate Aminotransferase","Gamma Glutamyl Transferase","Globulin","Total Bilirubin","Total Protein","DHEA-Sulphate","Follicle Stimulating Hormone","Free Androgen Index","Free Testosterone Calculation","Luteinizing Hormone","Oestradiol (E2)","Prolactin","Sex Hormone Binding Globulin","Testosterone","Free T4 (thyroxine)","Thyroid Stimulating Hormone"]'::jsonb),
    -- Tiredness/Fatigue Profile: the page lists 18, ours held 18.
    ('4c2d124e-68cb-4a3f-a471-893cf4ba56d2'::uuid,
      '["Haemoglobin","Red Cell Count","Haematocrit","Mean Cell Volume (MCV)","Mean Cell Haemoglobin (MCH)","Mean Cell Haemoglobin Concentration (MCHC)","White Cell Count","Platelet Count","Red Cell Distribution Width (RDW)","Mean Platelet Volume (MPV)","Iron","Ferritin","Transferrin","Total Iron-Binding Capacity (TIBC)","Transferrin Saturation","Thyroid Stimulating Hormone (TSH)","Free T4 (Thyroxine)","Vitamin D"]'::jsonb,
      '["Ferritin","Iron","Total Iron-Binding Capacity","Transferrin Saturation","Unsaturated Iron-Binding Capacity","Free T4 (thyroxine)","Thyroid Stimulating Hormone","Haematocrit","Haemoglobin","Mean Cell Haemoglobin Concentration","Mean Cell Haemoglobin","Mean Cell Volume (MCV)","Mean Platelet Volume","Platelet Count","Red Cell Count","Red Cell Distribution Width","White Cell Count","Vitamin D (25-OH)"]'::jsonb),
    -- Ultimate Athlete Performance: the page lists 67, ours held 31.
    ('3355c156-454d-4927-a01a-d0d8471e3e73'::uuid,
      '["Testosterone","Free T","SHBG","Cortisol","Progesterone","Oestradiol","LH","FSH","DHEA-S","TSH","Free T3","Free T4","Thyroid Peroxidase Antibodies","Thyroglobulin Antibodies","Vitamin D","B12","Folate","Magnesium","Iron studies","ALT","AST","GGT","ALP","Urea","Creatinine","eGFR","HDL","LDL","Total Cholesterol","Triglycerides","TC"]'::jsonb,
      '["Adjusted Calcium","Calcium","Creatine Kinase","Alanine Transaminase","Albumin","Alkaline Phosphatase","Aspartate Aminotransferase","Gamma Glutamyl Transferase","Globulin","Total Bilirubin","Total Protein","Antithyroglobulin Antibodies","Free T3 (triiodothyronine)","Free T4 (thyroxine)","Thyroid Peroxidase Antibodies","Thyroid Stimulating Hormone","Basophils","Eosinophils","Haematocrit","Haemoglobin","Lymphocytes","Mean Cell Haemoglobin Concentration","Mean Cell Haemoglobin","Mean Cell Volume (MCV)","Mean Platelet Volume","Monocytes","Neutrophils","Platelet Count","Red Cell Count","Red Cell Distribution Width","White Cell Count","Cancer Antigen 125 (CA125)","Cholesterol - Total","HDL percentage","High-Density Lipoprotein (HDL) Cholesterol","Low Density Lipoprotein","Non-HDL-Cholesterol","Total Cholesterol : HDL Ratio","Triglyceride","Very Low-Density Lipoprotein Calculated","Cortisol","DHEA-Sulphate","Follicle Stimulating Hormone","Free Androgen Index","Free Testosterone Calculation","Luteinizing Hormone","Oestradiol (E2)","Progesterone","Prolactin","Sex Hormone Binding Globulin","Testosterone","Creatinine","Sodium","Urea","estimated Glomerular Filtration Rate (eGFR)","Ferritin","Iron","Total Iron-Binding Capacity","Unsaturated Iron-Binding Capacity","Folate","Vitamin B12","Vitamin D (25-OH)","HbA1c %","HbA1c (Glycosylated Haemoglobin)","High Sensitivity C-Reactive Protein","Magnesium","Urate (Uric acid)"]'::jsonb),
    -- Ultimate Athlete Performance (with PSA): the page lists 63, ours held 31.
    ('ba1a5dd5-0e6e-4599-9a3b-26d535b38f7f'::uuid,
      '["Testosterone","Free T","SHBG","Cortisol","Progesterone","Oestradiol","LH","FSH","DHEA-S","TSH","Free T3","Free T4","Thyroid Peroxidase Antibodies","Thyroglobulin Antibodies","Vitamin D","B12","Folate","Magnesium","Iron studies","ALT","AST","GGT","ALP","Urea","Creatinine","eGFR","HDL","LDL","Total Cholesterol","Triglycerides","TC"]'::jsonb,
      '["Adjusted Calcium","Calcium","Creatine Kinase","Alanine Transaminase","Albumin","Alkaline Phosphatase","Aspartate Aminotransferase","Gamma Glutamyl Transferase","Globulin","Total Bilirubin","Total Protein","Antithyroglobulin Antibodies","Free T3 (triiodothyronine)","Free T4 (thyroxine)","Thyroid Peroxidase Antibodies","Thyroid Stimulating Hormone","Basophils","Eosinophils","Haematocrit","Haemoglobin","Lymphocytes","Mean Cell Haemoglobin Concentration","Mean Cell Haemoglobin","Mean Cell Volume (MCV)","Mean Platelet Volume","Monocytes","Neutrophils","Platelet Count","Red Cell Count","Red Cell Distribution Width","White Cell Count","Chloride","Creatinine","Sodium","Urea","estimated Glomerular Filtration Rate (eGFR)","Cholesterol - Total","High-Density Lipoprotein (HDL) Cholesterol","Low Density Lipoprotein","Non-HDL-Cholesterol","Total Cholesterol : HDL Ratio","Triglyceride","Cortisol","DHEA-Sulphate","Follicle Stimulating Hormone","Free Testosterone Calculation","Luteinizing Hormone","Oestradiol (E2)","Progesterone","Prolactin","Sex Hormone Binding Globulin","Testosterone","Ferritin","Iron","Total Iron-Binding Capacity","Unsaturated Iron-Binding Capacity","Folate","Vitamin B12","Vitamin D (25-OH)","HbA1c (Glycosylated Haemoglobin)","High Sensitivity C-Reactive Protein","Prostate Specific Antigen","Urate (Uric acid)"]'::jsonb),
    -- Well Man Premier Plus Profile: the page lists 50, ours held 23.
    ('3753e7ca-6e1e-4f9d-87b6-20324dc81674'::uuid,
      '["Full blood count","Haemoglobin","Red cells","White cells","Platelets","Kidney function","Liver function","Bone health","Muscle health","Cholesterol profile","Iron studies","Diabetes (HbA1c)","Thyroid function","hsCRP","Vitamin B12","Folate","Vitamin D","Testosterone","Ferritin","Calcium","Creatine kinase","Gout","Uric ac"]'::jsonb,
      '["Adjusted Calcium","Calcium","Creatine Kinase","Alanine Transaminase","Albumin","Alkaline Phosphatase","Aspartate Aminotransferase","Gamma Glutamyl Transferase","Globulin","Total Bilirubin","Total Protein","Basophils","Eosinophils","Haematocrit","Haemoglobin","Lymphocytes","Mean Cell Haemoglobin Concentration","Mean Cell Haemoglobin","Mean Cell Volume (MCV)","Mean Platelet Volume","Monocytes","Neutrophils","Platelet Count","Red Cell Count","Red Cell Distribution Width","White Cell Count","Cholesterol - Total","HDL percentage","High-Density Lipoprotein (HDL) Cholesterol","Low Density Lipoprotein","Total Cholesterol : HDL Ratio","Triglyceride","Creatinine","Urea","estimated Glomerular Filtration Rate (eGFR)","Ferritin","Iron","Total Iron-Binding Capacity","Transferrin Saturation","Unsaturated Iron-Binding Capacity","Folate","Vitamin B12","Vitamin D (25-OH)","Free T4 (thyroxine)","Thyroid Stimulating Hormone","HbA1c (Glycosylated Haemoglobin)","High Sensitivity C-Reactive Protein","Magnesium","Testosterone","Urate (Uric acid)"]'::jsonb)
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
       'migration_20261228141000'
from before b
join changed using (id);
