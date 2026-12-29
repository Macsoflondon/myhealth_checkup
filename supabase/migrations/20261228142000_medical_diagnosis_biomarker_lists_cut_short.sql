-- Medical Diagnosis biomarker lists that were cut short.
--
-- An earlier version of the page sync read only the first 6,000 characters
-- after "tests included", so seven stored lists stop part way, two of them in
-- the middle of a word ("Creatine Kinas", "Triglycerid"). The reader was fixed
-- later, but a sync never overwrites a stored list, so the short lists stayed:
-- the site names 18 biomarkers on a test that measures 41.
--
-- Each list is the provider's own, read from its product page on 28 December
-- 2026. No locked biomarker table is touched here.
--
-- Data only. A row changes only while it still holds the short list, so this
-- is safe to run twice and does nothing on a copy without these rows. The old
-- list and count are kept in product_change_log ('biomarkers_corrected').
with corrections (id, held, correct) as (
  values
    -- Allergy profile VI (30) Atopic: the page lists 30, ours held 16.
    ('4ebd7b7d-3fe1-40b0-a1e2-35a384b2746e'::uuid,
      '["D-01 Dermatophagoides pteronyssinus","D-02 Dermatophagoides farinae","E-01 Cat epithelium","E-02/05 Dog epithelium/dander","F-01 Egg white","F-02 Milk","F-03 Codfish","F-09 Rice","F-13 Peanut","F-14 Soya","F-25 Tomato","F-31 Carrot","F-49 Apple","F-75 Egg yolk","F-76 Alpha-lactalbumin","F-77 Beta-lactoglobulin"]'::jsonb,
      '["D-01 Dermatophagoides pteronyssinus","D-02 Dermatophagoides farinae","E-01 Cat epithelium","E-02/05 Dog epithelium/dander","F-01 Egg white","F-02 Milk","F-03 Codfish","F-09 Rice","F-13 Peanut","F-14 Soya","F-25 Tomato","F-31 Carrot","F-49 Apple","F-75 Egg yolk","F-76 Alpha-lactalbumin","F-77 Beta-lactoglobulin","F-78 Casein","W-06 Mugwort pollen","T-04 Hazel pollen","T-03 Birch pollen","M-03 Aspergillus fumigatus","M-02 Cladosporium herbarum","M-06 Alternaria alternata","K-202 Cross-reactive carbohydrate determinants","GX-07 Grass mix","G-12 Rye pollen","FX-29 Citrus mix","FX-10 Flour mix","F-93 Cacao","F-83 Chicken"]'::jsonb),
    -- Allergy profile VII (30) Paediatric: the page lists 30, ours held 19.
    ('d411e828-df81-4cc7-9e92-81003af2e1a3'::uuid,
      '["Dermatophagoides pteronyssinus","Cross-reactive carbohydrate determinants","Birch pollen","Mugwort pollen","Alternaria alternata","Aspergillus fumigatus","Cladosporium herbarum","Grass mix","Flour mix","Cacao","Chicken","Casein","Beta-lactoglobulin","Alpha-lactalbumin","Egg yolk","Apple","Potato","Carrot","Hazelnut"]'::jsonb,
      '["Dermatophagoides pteronyssinus","Cross-reactive carbohydrate determinants","Birch pollen","Mugwort pollen","Alternaria alternata","Aspergillus fumigatus","Cladosporium herbarum","Grass mix","Flour mix","Cacao","Chicken","Casein","Beta-lactoglobulin","Alpha-lactalbumin","Egg yolk","Apple","Potato","Carrot","Hazelnut","Soya","Peanut","Rice","Codfish","Milk","Egg white","Bovine Serum Albumin","Horse epithelium","Dog epithelium","Cat epithelium","Dermatophagoides farinae"]'::jsonb),
    -- Allergy profile VIII (20) Inhalation: the page lists 21, ours held 12.
    ('2906891f-f776-4171-9d69-a911ea238f1a'::uuid,
      '["M-02 Cladosporium herbarum","M-01 Penicillium notatum","G-12 Rye pollen","G-06 Timothy Grass pollen","E-84 Hamster epithelium","E-82 Rabbit epithelium","E-03 Horse epithelium","E-06 Guinea Pig epithelium","E-02/05 Dog epithelium/dander","E-01 Cat epithelium","D-02 Dermatophagoides farinae","D-01 Dermatophagoid"]'::jsonb,
      '["M-02 Cladosporium herbarum","M-01 Penicillium notatum","G-12 Rye pollen","G-06 Timothy Grass pollen","E-84 Hamster epithelium","E-82 Rabbit epithelium","E-03 Horse epithelium","E-06 Guinea Pig epithelium","E-02/05 Dog epithelium/dander","E-01 Cat epithelium","D-02 Dermatophagoides farinae","D-01 Dermatophagoides pteronyssinus","M-03 Aspergillus fumigatus","M-06 Alternaria alternata","T-02 Alder pollen","T-03 Birch pollen","T-04 Hazel pollen","T-07 White Oak pollen","W-06 Mugwort pollen","W-09 Plantain pollen","K-202 Cross-reactive carbohydrate determinants"]'::jsonb),
    -- Comprehensive Profile +: the page lists 41, ours held 18.
    ('a03bd3fd-55aa-43eb-a229-efbf610da487'::uuid,
      '["Free Triiodothyronine (FT3)","Bicarbonate","Anion Gap","Chloride (Cl)","Lipase","Sodium","Potassium","Glucose","Urea","Creatinine","Calcium","Phosphates Inorganic","Proteins Total","Bilirubin Total","Gamma-Glutamyl Transferase (GGT)","Aspartate Aminotransferase (AST)","Alanine Aminotransferase (ALT)","Creatine Kinas"]'::jsonb,
      '["Free Triiodothyronine (FT3)","Bicarbonate","Anion Gap","Chloride (Cl)","Lipase","Sodium","Potassium","Glucose","Urea","Creatinine","Calcium","Phosphates Inorganic","Proteins Total","Bilirubin Total","Gamma-Glutamyl Transferase (GGT)","Aspartate Aminotransferase (AST)","Alanine Aminotransferase (ALT)","Creatine Kinase (CK)","Uric Acid","Iron","Cholesterol Total","Triglycerides","Full Blood Count (FBC) + Differential","ESR","Free Thyroxine (FT4)","Thyroid-Stimulating Hormone (TSH)","High-Density Lipoprotein (HDL Cholesterol)","LDL - Cholesterol","CHOL RISK FACTOR","C-Reactive Protein (CRP)","Alkaline Phosphatase (ALP)","Amylase","Albumin","Globulin","Lactate Dehydrogenase (LDH)","Bilirubin Direct","Bilirubin Indirect","Magnesium","Non-HDL","Ferritin","Calcium (adjusted)"]'::jsonb),
    -- Comprehensive Profile plus Premium Report: the page lists 36, ours held 18.
    ('a9b5d749-6826-4c3c-b847-effb07ce52c5'::uuid,
      '["Sodium","Potassium","Glucose","Urea","Creatinine","Calcium","Phosphates Inorganic","Proteins Total","Bilirubin Total","Gamma-Glutamyl Transferase (GGT)","Aspartate Aminotransferase (AST)","Alanine Aminotransferase (ALT)","Creatine Kinase (CK)","Uric Acid","Iron","Cholesterol Total","Triglycerides","Full Blood Count"]'::jsonb,
      '["Sodium","Potassium","Glucose","Urea","Creatinine","Calcium","Phosphates Inorganic","Proteins Total","Bilirubin Total","Gamma-Glutamyl Transferase (GGT)","Aspartate Aminotransferase (AST)","Alanine Aminotransferase (ALT)","Creatine Kinase (CK)","Uric Acid","Iron","Cholesterol Total","Triglycerides","Full Blood Count (FBC) + Differential","ESR","Free Thyroxine (FT4)","Thyroid-Stimulating Hormone (TSH)","High-Density Lipoprotein (HDL Cholesterol)","LDL - Cholesterol","CHOL RISK FACTOR","C-Reactive Protein (CRP)","Alkaline Phosphatase (ALP)","Amylase","Albumin","Globulin","Lactate Dehydrogenase (LDH)","Bilirubin Direct","Bilirubin Indirect","Magnesium","Non-HDL","Ferritin","Calcium (adjusted)"]'::jsonb),
    -- Detox Profile Plus: the page lists 17, ours held 15.
    ('dddd5e1d-0343-4c76-a12a-8b81544b171c'::uuid,
      '["HbA1c (Glycated Hemoglobin)","Urea","Creatinine","Sodium","Potassium","Magnesium","ALT (Alanine Transaminase)","AST (Aspartate Aminotransferase)","Gamma-GT (GGT)","ALP (Alkaline Phosphatase)","Total Bilirubin (TBIL)","Total Cholesterol","HDL (High-Density Lipoprotein)","LDL (Low-Density Lipoprotein)","Triglycerid"]'::jsonb,
      '["Glycated Haemoglobin (HbA1c)","Iron","Cholesterol Total","Triglycerides","Aspartate Aminotransferase (AST)","Alanine Aminotransferase (ALT)","Gamma-Glutamyl Transferase (GGT)","Bilirubin Total","Sodium","Potassium","Urea","Creatinine","Magnesium","Full Blood Count (FBC) + Differential","Alkaline Phosphatase (ALP)","High-Density Lipoprotein (HDL Cholesterol)","LDL - Cholesterol"]'::jsonb),
    -- Men's Essentials Plus: the page lists 16, ours held 11.
    ('05dce4d6-a2dd-4887-9744-6377e86a2c6a'::uuid,
      '["Prostate-Specific Antigen (PSA)","Alanine Aminotransferase (ALT)","Aspartate Aminotransferase (AST)","Testosterone","Sex Hormone Binding Globulin (SHBG)","Glycated Haemoglobin (HbA1c)","Lipase","C-Reactive Protein High-Sensitivity (hsCRP)","Lipoprotein (a)","Full Blood Count (FBC) + Differential","Cholesterol"]'::jsonb,
      '["Prostate-Specific Antigen (PSA)","Alanine Aminotransferase (ALT)","Aspartate Aminotransferase (AST)","Testosterone","Sex Hormone Binding Globulin (SHBG)","Glycated Haemoglobin (HbA1c)","Lipase","C-Reactive Protein High-Sensitivity (hsCRP)","Lipoprotein (a)","Full Blood Count (FBC) + Differential","Cholesterol Total","Triglycerides","High-Density Lipoprotein (HDL Cholesterol)","LDL - Cholesterol","CHOL RISK FACTOR","Non-HDL"]'::jsonb)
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
                          'biomarker_count', jsonb_array_length(b.correct),
                          'source', b.url),
       'migration_20261228142000'
from before b
join changed using (id);
