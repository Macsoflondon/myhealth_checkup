do $$
declare k text;
begin
  select decrypted_secret into k from vault.decrypted_secrets where name = 'biomarker_lock_key' limit 1;
  if k is null or k = '' then raise exception 'Biomarker unlock key unavailable; aborting'; end if;
  perform set_config('app.biomarker_unlock', k, true);
end $$;

create or replace function bioaudit.expand(e jsonb) returns jsonb language plpgsql stable as $f$
declare mt text; ct text; mj jsonb := '{}'::jsonb; cj jsonb := '{}'::jsonb; o text := coalesce(e->>'O', ''); cc text := coalesce(e->>'C', ''); res jsonb;
begin
  select j into mt from bioaudit.tpl where k = 'm:' || coalesce(e->>'m', '');
  select j into ct from bioaudit.tpl where k = 'c:' || coalesce(e->>'cx', '');
  if mt is not null then mj := replace(replace(mt, '{O}', o), '{C}', cc)::jsonb; end if;
  if ct is not null then cj := replace(replace(ct, '{O}', o), '{C}', cc)::jsonb; end if;
  res := mj || cj || e;
  if cc <> '' and not (e ? 'c') then res := res || jsonb_build_object('c', jsonb_build_array(upper(left(cc, 1)) || substr(cc, 2))); end if;
  return res || jsonb_build_object('force', coalesce(mj->'force', '{}'::jsonb) || coalesce(cj->'force', '{}'::jsonb) || coalesce(e->'force', '{}'::jsonb));
end $f$;

create or replace function bioaudit.add_tpl(p_rows jsonb, p_d jsonb default '{}'::jsonb) returns jsonb language sql as $f$
  select bioaudit.add((select jsonb_agg(bioaudit.expand(e)) from jsonb_array_elements(p_rows) e), p_d)
$f$;
revoke all on function bioaudit.add_tpl(jsonb, jsonb) from public;
revoke all on function bioaudit.expand(jsonb) from public;

insert into bioaudit.tpl(k, j) values
('m:GENE', $j${"w":"A genetic test that reads your {O} gene to look for inherited changes (variants) linked with {C}.","y":"Finding a harmful variant can explain a personal or family history of {C}. It allows earlier screening and testing for relatives.","a":"Your inherited DNA does not change over time. Results depend on which variant types the laboratory can detect, and some variants are of uncertain significance.","r":"Your genetic result does not change, so the test does not need repeating. Variants of uncertain significance may be reclassified as evidence grows.","s":"A pathogenic or likely pathogenic variant in {O} increases the risk of {C}. A negative result does not remove risk from other genes or causes.","u":"Genotype (variant found or not found)","rr":{"both":{"normal":["No pathogenic variant found","Negative","No harmful variant was found in {O}."],"borderline":["Variant of uncertain significance","Uncertain","A variant was found whose effect is not yet known. It should not be used to make medical decisions."],"high":["Pathogenic or likely pathogenic variant","Positive","A harmful variant was found in {O}."]}},"hi":"an inherited risk of {C}","gl":"No harmful variant was found in {O}. This lowers, but does not remove, the chance of an inherited condition linked with this gene.","gh":"A harmful variant was found in {O}. A clinical genetics service can explain your risk, screening options and testing for relatives.","b":"Whole blood (EDTA) or saliva, for DNA","t":["Genetic findings should be confirmed and explained by a clinical genetics service before any medical decisions.","Many variants found on large gene panels are of uncertain significance and should not change your care."],"i":"🧬"}$j$),
('c:GCA', $j${"bs":"MU","x":["Often no symptoms","Cancer in several relatives or at a young age"],"f":["Tell relatives so they can consider testing","Attend any extra screening you are offered","Avoid smoking, limit alcohol and keep a healthy weight"],"ug":"See your GP promptly about a new lump, unexplained bleeding, weight loss or a change in bowel habit, whatever your genetic result.","im":"Your genes cannot change, but extra screening and, for some genes, preventive treatment or surgery lower cancer risk. Ask your GP about referral to a clinical genetics service.","z":["BRCA1/BRCA2 Genetic Testing","Lynch Syndrome (MMR Gene Testing)"]}$j$),
('c:GCV', $j${"bs":"CV","x":["Often no symptoms","Palpitations","Fainting, especially during exercise","Chest pain","Breathlessness"],"f":["Tell relatives so they can consider testing and heart screening","Attend recommended heart checks, such as an ECG and echocardiogram","Ask your cardiologist which sports and medicines are safe for you"],"ug":"Call 999 if you have chest pain or collapse. Seek urgent advice for fainting during exercise or palpitations with dizziness.","im":"Regular heart checks, medicines and, for some people, a device such as an ICD reduce risk. Ask your GP about referral to an inherited cardiac conditions service.","z":["NT-proBNP","Troponin"]}$j$),
('c:GLIP', $j${"bs":"CV","x":["Usually no symptoms","Fatty deposits on tendons or around the eyes","Early heart disease in the family"],"f":["Eat a diet low in saturated fat","Take lipid-lowering medicine if prescribed","Tell relatives so they can have their cholesterol checked"],"ug":"Call 999 if you have chest pain. Seek urgent advice for severe abdominal pain if you have very high triglycerides, as this can mean pancreatitis.","im":"Diet, exercise and lipid-lowering medicines control most inherited lipid disorders. Ask your GP about referral to a lipid clinic.","z":["LDL Cholesterol","Triglycerides","Lipoprotein(a)"]}$j$)
on conflict (k) do update set j = excluded.j;

with v(g, cx, cc) as (values
('ABCC9','GCV','Cantú syndrome, dilated cardiomyopathy and atrial fibrillation'),('ABCG5','GLIP','sitosterolaemia (high plant sterol levels)'),('ABCG8','GLIP','sitosterolaemia (high plant sterol levels)'),
('ACTA1','GCV','inherited muscle disease (nemaline myopathy), sometimes with heart involvement'),('ACTA2','GCV','familial thoracic aortic aneurysm and dissection'),('ACTC1','GCV','hypertrophic and dilated cardiomyopathy'),
('ACTN2','GCV','hypertrophic and dilated cardiomyopathy'),('AKAP9','GCV','long QT syndrome (limited evidence)'),('ALMS1','GCV','Alström syndrome, which can include cardiomyopathy'),
('ANK2','GCV','ankyrin-B syndrome and heart rhythm disorders'),('ANKRD1','GCV','dilated cardiomyopathy (limited evidence)'),('APOA4','GLIP','inherited lipid disorders (limited evidence)'),
('APOA5','GLIP','severe hypertriglyceridaemia (familial chylomicronaemia)'),('APOC2','GLIP','familial chylomicronaemia syndrome (very high triglycerides)'),('BAG3','GCV','dilated cardiomyopathy and myofibrillar myopathy'),
('BRAF','GCV','Noonan and cardiofaciocutaneous syndromes, which can affect the heart'),('CACNA1C','GCV','long QT syndrome (Timothy syndrome) and Brugada syndrome'),('CACNA2D1','GCV','Brugada syndrome and short QT syndrome (limited evidence)'),
('CACNB2','GCV','Brugada syndrome'),('CALM1','GCV','calmodulinopathy, a cause of long QT syndrome and CPVT'),('CALR3','GCV','hypertrophic cardiomyopathy (limited evidence)'),
('CASQ2','GCV','catecholaminergic polymorphic ventricular tachycardia (CPVT)'),('CAV3','GCV','long QT syndrome and caveolinopathy muscle disease'),('CBL','GCV','Noonan syndrome-like disorder, which can affect the heart'),
('CBS','GCV','homocystinuria, which raises the risk of blood clots'),('CETP','GLIP','inherited differences in HDL cholesterol'),('COL3A1','GCV','vascular Ehlers-Danlos syndrome (fragile arteries)'),
('COL5A1','GCV','classical Ehlers-Danlos syndrome'),('COL5A2','GCV','classical Ehlers-Danlos syndrome'),('COX15','GCV','mitochondrial disease with hypertrophic cardiomyopathy'),
('CREB3L3','GLIP','inherited hypertriglyceridaemia'),('CRELD1','GCV','atrioventricular septal defect, a congenital heart defect'),('CRYAB','GCV','myofibrillar myopathy and cardiomyopathy'),
('CSRP3','GCV','hypertrophic and dilated cardiomyopathy'),('CTF1','GCV','dilated cardiomyopathy (limited evidence)'),('DES','GCV','desmin-related myopathy, cardiomyopathy and heart rhythm disorders'),
('DMD','GCV','Duchenne and Becker muscular dystrophy and dilated cardiomyopathy'),('DNAJC19','GCV','DCMA syndrome (dilated cardiomyopathy with ataxia)'),('DOLK','GCV','a congenital glycosylation disorder with dilated cardiomyopathy'),
('DPP6','GCV','familial idiopathic ventricular fibrillation'),('DSC2','GCV','arrhythmogenic cardiomyopathy'),('DSG2','GCV','arrhythmogenic cardiomyopathy'),
('DSP','GCV','arrhythmogenic and dilated cardiomyopathy'),('DTNA','GCV','left ventricular non-compaction cardiomyopathy'),('EFEMP2','GCV','cutis laxa with aortic aneurysm'),
('ELN','GCV','supravalvular aortic stenosis and cutis laxa'),('EMD','GCV','Emery-Dreifuss muscular dystrophy with heart rhythm problems'),('EYA4','GCV','dilated cardiomyopathy with hearing loss'),
('FBN1','GCV','Marfan syndrome'),('FBN2','GCV','congenital contractural arachnodactyly (Beals syndrome)'),('FHL1','GCV','muscle disease with hypertrophic cardiomyopathy'),
('FHL2','GCV','cardiomyopathy (limited evidence)'),('FKRP','GCV','limb-girdle muscular dystrophy with cardiomyopathy'),('FKTN','GCV','muscular dystrophy with dilated cardiomyopathy'),
('FXN','GCV','Friedreich''s ataxia, which causes hypertrophic cardiomyopathy'),('GAA','GCV','Pompe disease, a glycogen storage disorder that can affect the heart'),('GATAD1','GCV','dilated cardiomyopathy'),
('GCKR','GLIP','inherited differences in triglycerides and blood sugar'),('GJA5','GCV','familial atrial fibrillation'),('GLA','GCV','Fabry disease, which can cause hypertrophic cardiomyopathy'),
('GPD1L','GCV','Brugada syndrome'),('GPIHBP1','GLIP','familial chylomicronaemia syndrome (very high triglycerides)'),('HADHA','GCV','LCHAD deficiency, a fat metabolism disorder that can affect the heart'),
('HCN4','GCV','sick sinus syndrome and a slow heart rhythm'),('HRAS','GCV','Costello syndrome, which can cause hypertrophic cardiomyopathy'),('HSPB8','GCV','myofibrillar myopathy and inherited neuropathy'),
('ILK','GCV','dilated cardiomyopathy (limited evidence)'),('JAG1','GCV','Alagille syndrome, which can include heart defects'),('JPH2','GCV','hypertrophic cardiomyopathy'),
('JUP','GCV','arrhythmogenic cardiomyopathy (Naxos disease)'),('KCNA5','GCV','familial atrial fibrillation'),('KCND3','GCV','Brugada syndrome'),
('KCNE1','GCV','long QT syndrome'),('KCNE2','GCV','long QT syndrome'),('KCNE3','GCV','Brugada syndrome (limited evidence)'),
('KCNH2','GCV','long QT syndrome type 2'),('KCNJ2','GCV','Andersen-Tawil syndrome (long QT syndrome type 7)'),('KCNJ5','GCV','long QT syndrome and inherited aldosterone excess'),
('KCNJ8','GCV','early repolarisation and Brugada syndrome (limited evidence)'),('KCNQ1','GCV','long QT syndrome type 1'),('KLF10','GCV','inherited heart conditions (limited evidence)'),
('KRAS','GCV','Noonan syndrome, which can affect the heart'),('LAMA2','GCV','congenital muscular dystrophy'),('LAMA4','GCV','dilated cardiomyopathy (limited evidence)'),
('LAMP2','GCV','Danon disease, which causes severe cardiomyopathy'),('LDB3','GCV','myofibrillar myopathy and cardiomyopathy'),('LDLR','GLIP','familial hypercholesterolaemia'),
('LDLRAP1','GLIP','autosomal recessive hypercholesterolaemia'),('LMF1','GLIP','familial chylomicronaemia syndrome (very high triglycerides)'),('LMNA','GCV','dilated cardiomyopathy with conduction disease and muscular dystrophy'),
('LPL','GLIP','familial chylomicronaemia syndrome (lipoprotein lipase deficiency)'),('LTBP2','GCV','inherited eye and connective tissue disorders (limited heart evidence)'),('MAP2K1','GCV','cardiofaciocutaneous syndrome, which can affect the heart'),
('MAP2K2','GCV','cardiofaciocutaneous syndrome, which can affect the heart'),('MIB1','GCV','left ventricular non-compaction cardiomyopathy'),('MURC','GCV','dilated cardiomyopathy (limited evidence)'),
('MYBPC3','GCV','hypertrophic cardiomyopathy'),('MYH11','GCV','familial thoracic aortic aneurysm and patent ductus arteriosus'),('MYH6','GCV','cardiomyopathy and atrial septal defect'),
('MYH7','GCV','hypertrophic and dilated cardiomyopathy'),('MYL2','GCV','hypertrophic cardiomyopathy'),('MYL3','GCV','hypertrophic cardiomyopathy'),
('MYLK','GCV','familial thoracic aortic aneurysm and dissection'),('MYLK2','GCV','hypertrophic cardiomyopathy (limited evidence)'),('MYO6','GCV','hearing loss with hypertrophic cardiomyopathy (limited evidence)'),
('MYOZ2','GCV','hypertrophic cardiomyopathy'),('MYPN','GCV','dilated and hypertrophic cardiomyopathy'),('NEXN','GCV','hypertrophic and dilated cardiomyopathy'),
('NKX2-5','GCV','congenital heart defects and conduction disease'),('NODAL','GCV','heterotaxy and congenital heart defects'),('NOTCH1','GCV','bicuspid aortic valve and other congenital heart defects'),
('NPPA','GCV','familial atrial fibrillation'),('NRAS','GCV','Noonan syndrome, which can affect the heart'),('PCSK9','GLIP','familial hypercholesterolaemia'),
('PDLIM3','GCV','cardiomyopathy (limited evidence)'),('PKP2','GCV','arrhythmogenic cardiomyopathy'),('PLN','GCV','dilated and arrhythmogenic cardiomyopathy'),
('PRDM16','GCV','left ventricular non-compaction and dilated cardiomyopathy'),('PRKAG2','GCV','PRKAG2 syndrome (hypertrophic cardiomyopathy with Wolff-Parkinson-White)'),('PRKAR1A','GCV','Carney complex, which causes heart myxomas and endocrine tumours'),
('PTPN11','GCV','Noonan syndrome, which can affect the heart'),('RAF1','GCV','Noonan syndrome with hypertrophic cardiomyopathy'),('RANGRF','GCV','Brugada syndrome (limited evidence)'),
('RBM20','GCV','dilated cardiomyopathy'),('RYR1','GCV','malignant hyperthermia susceptibility and congenital myopathy'),('RYR2','GCV','catecholaminergic polymorphic ventricular tachycardia (CPVT)'),
('SALL4','GCV','Duane-radial ray syndrome, which can include heart defects'),('SCN1B','GCV','Brugada syndrome and conduction disease'),('SCN2B','GCV','Brugada syndrome and atrial fibrillation (limited evidence)'),
('SCN3B','GCV','Brugada syndrome (limited evidence)'),('SCN4B','GCV','long QT syndrome (limited evidence)'),('SCN5A','GCV','Brugada syndrome, long QT syndrome type 3 and conduction disease'),
('SCO2','GCV','mitochondrial disease with hypertrophic cardiomyopathy'),('SEPN1','GCV','SELENON-related congenital myopathy'),('SGCB','GCV','limb-girdle muscular dystrophy with cardiomyopathy'),
('SGCD','GCV','limb-girdle muscular dystrophy and dilated cardiomyopathy'),('SGCG','GCV','limb-girdle muscular dystrophy with cardiomyopathy'),('SHOC2','GCV','Noonan-like syndrome, which can affect the heart'),
('SLC25A4','GCV','mitochondrial myopathy and cardiomyopathy'),('SLC2A10','GCV','arterial tortuosity syndrome'),('SMAD3','GCV','Loeys-Dietz syndrome (aortic aneurysm and arthritis)'),
('SNTA1','GCV','long QT syndrome (limited evidence)'),('SOS1','GCV','Noonan syndrome, which can affect the heart'),('SREBF2','GLIP','inherited cholesterol disorders (limited evidence)'),
('TAZ','GCV','Barth syndrome (cardiomyopathy and low neutrophils)'),('TBX20','GCV','congenital heart defects and cardiomyopathy'),('TBX3','GCV','ulnar-mammary syndrome'),
('TBX5','GCV','Holt-Oram syndrome (heart and upper limb defects)'),('TCAP','GCV','limb-girdle muscular dystrophy and cardiomyopathy'),('TGFB2','GCV','Loeys-Dietz syndrome (aortic aneurysm)'),
('TGFB3','GCV','Loeys-Dietz syndrome (aortic aneurysm)'),('TGFBR1','GCV','Loeys-Dietz syndrome (aortic aneurysm)'),('TGFBR2','GCV','Loeys-Dietz syndrome (aortic aneurysm)'),
('TMEM43','GCV','arrhythmogenic cardiomyopathy'),('TMPO','GCV','dilated cardiomyopathy (limited evidence)'),('TNNC1','GCV','hypertrophic and dilated cardiomyopathy'),
('TNNI3','GCV','hypertrophic and restrictive cardiomyopathy'),('TNNT2','GCV','hypertrophic and dilated cardiomyopathy'),('TPM1','GCV','hypertrophic and dilated cardiomyopathy'),
('TRDN','GCV','triadin knockout syndrome, an inherited heart rhythm disorder'),('TRIM63','GCV','hypertrophic cardiomyopathy'),('TRPM4','GCV','inherited heart block and Brugada syndrome'),
('TTN','GCV','dilated cardiomyopathy'),('TXNRD2','GCV','dilated cardiomyopathy (limited evidence)'),('VCL','GCV','dilated and hypertrophic cardiomyopathy'),
('ZBTB17','GCV','left ventricular non-compaction (limited evidence)'),('ZHX3','GCV','inherited heart conditions (limited evidence)'),('ZIC3','GCV','heterotaxy and congenital heart defects'),
('ABRAXAS1','GCA','hereditary breast cancer (limited evidence)'),('ACD','GCA','familial melanoma and telomere disorders'),('AIP','GCA','familial pituitary tumours'),
('AKT1','GCA','Proteus syndrome and overgrowth with tumour risk'),('BAP1','GCA','BAP1 tumour predisposition syndrome (eye melanoma, mesothelioma and kidney cancer)'),('BARD1','GCA','hereditary breast cancer'),
('BLM','GCA','Bloom syndrome, which raises the risk of many cancers'),('BRIP1','GCA','ovarian cancer'),('CASR','GCA','inherited parathyroid and calcium disorders'),
('CDC73','GCA','hyperparathyroidism-jaw tumour syndrome and parathyroid cancer'),('CDK4','GCA','familial melanoma'),('CDKN1B','GCA','multiple endocrine neoplasia type 4'),
('CDKN2A','GCA','familial melanoma and pancreatic cancer'),('CEBPA','GCA','familial acute myeloid leukaemia'),('CTRC','GCA','hereditary pancreatitis'),
('DDB2','GCA','xeroderma pigmentosum, which raises skin cancer risk'),('DICER1','GCA','DICER1 syndrome (lung, thyroid and ovarian tumours)'),('DIS3L2','GCA','Perlman syndrome and Wilms tumour'),
('ERCC1','GCA','DNA repair disorders, including xeroderma pigmentosum'),('ERCC2','GCA','xeroderma pigmentosum, which raises skin cancer risk'),('ERCC3','GCA','xeroderma pigmentosum, which raises skin cancer risk'),
('ERCC4','GCA','xeroderma pigmentosum and Fanconi anaemia'),('ERCC5','GCA','xeroderma pigmentosum, which raises skin cancer risk'),('FANCA','GCA','Fanconi anaemia'),
('FANCB','GCA','Fanconi anaemia'),('FANCC','GCA','Fanconi anaemia'),('FANCD2','GCA','Fanconi anaemia'),
('FANCE','GCA','Fanconi anaemia'),('FANCF','GCA','Fanconi anaemia'),('FANCG','GCA','Fanconi anaemia'),
('FANCI','GCA','Fanconi anaemia'),('FANCL','GCA','Fanconi anaemia'),('FANCM','GCA','Fanconi anaemia and breast cancer (limited evidence)'),
('FH','GCA','hereditary leiomyomatosis and kidney cancer'),('FLCN','GCA','Birt-Hogg-Dubé syndrome (kidney cancer and lung cysts)'),('GALNT12','GCA','bowel cancer (limited evidence)'),
('GATA2','GCA','GATA2 deficiency, which raises the risk of leukaemia'),('GPC3','GCA','Simpson-Golabi-Behmel syndrome (Wilms tumour and liver tumours)'),('GREM1','GCA','hereditary mixed polyposis and bowel cancer'),
('KIF1B','GCA','phaeochromocytoma and neuroblastoma (limited evidence)'),('KIT','GCA','familial gastrointestinal stromal tumours (GIST)'),('LZTR1','GCA','schwannomatosis and Noonan syndrome'),
('MAX','GCA','hereditary phaeochromocytoma and paraganglioma'),('MEN1','GCA','multiple endocrine neoplasia type 1'),('MET','GCA','hereditary papillary kidney cancer'),
('MITF','GCA','melanoma and kidney cancer'),('MRE11','GCA','breast cancer (limited evidence)'),('MSH3','GCA','adenomatous polyposis and bowel cancer'),
('NBN','GCA','Nijmegen breakage syndrome and a raised risk of breast and prostate cancer'),('NF1','GCA','neurofibromatosis type 1'),('NF2','GCA','NF2-related schwannomatosis (neurofibromatosis type 2)'),
('NSD1','GCA','Sotos syndrome, an overgrowth disorder with tumour risk'),('NTHL1','GCA','NTHL1-associated polyposis and bowel cancer'),('PDGFRA','GCA','familial gastrointestinal stromal tumours (GIST)'),
('PHOX2B','GCA','neuroblastoma and congenital central hypoventilation'),('PIK3CA','GCA','PIK3CA-related overgrowth'),('POT1','GCA','familial melanoma and other cancers'),
('PTCH1','GCA','Gorlin syndrome (basal cell skin cancers)'),('RAD50','GCA','breast cancer (limited evidence)'),('RAD51','GCA','breast cancer (limited evidence)'),
('RAD51B','GCA','breast and ovarian cancer (limited evidence)'),('RB1','GCA','retinoblastoma and other cancers'),('RECQL4','GCA','Rothmund-Thomson syndrome and bone cancer'),
('RET','GCA','multiple endocrine neoplasia type 2 (medullary thyroid cancer)'),('RHBDF2','GCA','tylosis with oesophageal cancer'),('RINT1','GCA','breast and other cancers (limited evidence)'),
('RUNX1','GCA','familial platelet disorder with a raised risk of leukaemia'),('SDHA','GCA','hereditary paraganglioma and phaeochromocytoma'),('SDHAF2','GCA','hereditary paraganglioma'),
('SDHB','GCA','hereditary paraganglioma, phaeochromocytoma and kidney cancer'),('SDHC','GCA','hereditary paraganglioma and phaeochromocytoma'),('SDHD','GCA','hereditary paraganglioma and phaeochromocytoma'),
('SLX4','GCA','Fanconi anaemia'),('SMARCA4','GCA','rhabdoid tumour predisposition and a rare ovarian cancer'),('SMARCB1','GCA','rhabdoid tumour predisposition and schwannomatosis'),
('SMARCE1','GCA','familial meningioma'),('SPINK1','GCA','hereditary pancreatitis'),('SPRED1','GCA','Legius syndrome'),
('SUFU','GCA','Gorlin syndrome and medulloblastoma'),('TERF2IP','GCA','familial melanoma (limited evidence)'),('TERT','GCA','telomere disorders and familial melanoma'),
('TMEM127','GCA','hereditary phaeochromocytoma'),('TSC1','GCA','tuberous sclerosis complex'),('TSC2','GCA','tuberous sclerosis complex'),
('VHL','GCA','von Hippel-Lindau disease'),('WT1','GCA','Wilms tumour predisposition'),('XPA','GCA','xeroderma pigmentosum, which raises skin cancer risk'),
('XPC','GCA','xeroderma pigmentosum, which raises skin cancer risk'),('XRCC2','GCA','breast cancer and Fanconi anaemia (limited evidence)'),('HOXB13','GCA','prostate cancer')
)
select bioaudit.add_tpl((select jsonb_agg(jsonb_build_object('n', g || ' gene', 'ab', g, 'sy', jsonb_build_array(g), 'm', 'GENE', 'cx', cx, 'O', g, 'C', cc)) from v), '{"cat":"Genetics & Pharmacogenomics"}'::jsonb);

select set_config('app.biomarker_unlock', '', true);