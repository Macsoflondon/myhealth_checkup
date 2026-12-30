interface AssetPointer {
  url: string;
}

const pointers = import.meta.glob<AssetPointer>(
  "../assets/providers/medical-diagnosis-kits/*.asset.json",
  { eager: true, import: "default" },
);

/** Lower-cased Medical Diagnosis test name to its designed kit box file. */
const KIT_FILES: Readonly<Record<string, string>> = {
  "3 hormones - mix&match": "md-kit-3-hormones-mix-match.png",
  "allergy profile i (11 individual allergens) + ige":
    "md-kit-allergy-profile-i-11-individual-allergens-ige.png",
  "allergy profile ii (20 individual allergens)":
    "md-kit-allergy-profile-ii-20-individual-allergens.png",
  "allergy profile iii (40 individual allergens)":
    "md-kit-allergy-profile-iii-40-individual-allergens.png",
  "allergy profile iv (16) uk panel":
    "md-kit-allergy-profile-iv-16-uk-panel.png",
  "allergy profile ix (20) food": "md-kit-allergy-profile-ix-20-food.png",
  "allergy profile v (16) uk panel + ige":
    "md-kit-allergy-profile-v-16-uk-panel-ige.png",
  "allergy profile vi (30) atopic": "md-kit-allergy-profile-vi-30-atopic.png",
  "allergy profile vii (30) paediatric":
    "md-kit-allergy-profile-vii-30-paediatric.png",
  "allergy profile viii (20) inhalation":
    "md-kit-allergy-profile-viii-20-inhalation.png",
  "allergy profile x - milk plus gluten":
    "md-kit-allergy-profile-x-milk-plus-gluten.png",
  "amenorrhea profile": "md-kit-amenorrhea-profile.png",
  "anaemia profile i": "md-kit-anaemia-profile-i.png",
  "anaemia profile ii": "md-kit-anaemia-profile-ii.png",
  "anaemia profile iii": "md-kit-anaemia-profile-iii.png",
  "andropause profile": "md-kit-andropause-profile.png",
  "antenatal profile": "md-kit-antenatal-profile.png",
  "basic vitamin screen": "md-kit-basic-vitamin-screen.png",
  "basic vitamin screen ii": "md-kit-basic-vitamin-screen-ii.png",
  "bloodborne pathogens": "md-kit-bloodborne-pathogens.png",
  "bone profile": "md-kit-bone-profile.png",
  "cardiac panel profile i": "md-kit-cardiac-panel-profile-i.png",
  "cardiac panel profile ii": "md-kit-cardiac-panel-profile-ii.png",
  "cardiac panel profile iii": "md-kit-cardiac-panel-profile-iii.png",
  "coagulation profile i": "md-kit-coagulation-profile-i.png",
  "coagulation profile ii": "md-kit-coagulation-profile-ii.png",
  "coeliac profile": "md-kit-coeliac-profile.png",
  "coeliac profile ii": "md-kit-coeliac-profile-ii.png",
  "comprehensive profile +": "md-kit-comprehensive-profile.png",
  "depression profile - females": "md-kit-depression-profile-females.png",
  "depression profile - males": "md-kit-depression-profile-males.png",
  "diabetes profile ii": "md-kit-diabetes-profile-ii.png",
  "fasting insulin resistance index (firi)":
    "md-kit-fasting-insulin-resistance-index-firi.png",
  "fsh-lh profile": "md-kit-fsh-lh-profile.png",
  "full biochemistry & haematology profile":
    "md-kit-full-biochemistry-haematology-profile.png",
  "full biochemistry & haematology profile & crp":
    "md-kit-full-biochemistry-haematology-profile-crp.png",
  "full biochemistry profile": "md-kit-full-biochemistry-profile.png",
  "gastrointestinal screen - bacteria":
    "md-kit-gastrointestinal-screen-bacteria.png",
  "gastrointestinal screen - helminths":
    "md-kit-gastrointestinal-screen-helminths.png",
  "gastrointestinal screen - parasites":
    "md-kit-gastrointestinal-screen-parasites.png",
  "gyne profile - female": "md-kit-gyne-profile-female.png",
  "gyne profile - male": "md-kit-gyne-profile-male.png",
  "gyne profile plus - female": "md-kit-gyne-profile-plus-female.png",
  "gyne profile plus - male": "md-kit-gyne-profile-plus-male.png",
  "heavy metals screen": "md-kit-heavy-metals-screen.png",
  "hematology profile": "md-kit-hematology-profile.png",
  "hepatic profile (lft, liver function tests)":
    "md-kit-hepatic-profile-lft-liver-function-tests.png",
  "hepatitis a b c profile": "md-kit-hepatitis-a-b-c-profile.png",
  "hepatitis a profile": "md-kit-hepatitis-a-profile.png",
  "hepatitis b profile": "md-kit-hepatitis-b-profile.png",
  "hirsutism profile": "md-kit-hirsutism-profile.png",
  "impotence profile": "md-kit-impotence-profile.png",
  "infertility profile - female": "md-kit-infertility-profile-female.png",
  "infertility profile - male": "md-kit-infertility-profile-male.png",
  "iron status profile": "md-kit-iron-status-profile.png",
  "lipid profile": "md-kit-lipid-profile.png",
  "liver, pancreas & stomach profile":
    "md-kit-liver-pancreas-stomach-profile.png",
  "lupus anticoagulant": "md-kit-lupus-anticoagulant.png",
  "menopausal profile": "md-kit-menopausal-profile.png",
  "mineral & vitamin screen": "md-kit-mineral-vitamin-screen.png",
  "mineral screen": "md-kit-mineral-screen.png",
  "mmr (measles igg, mumps igg, rubella igg)":
    "md-kit-mmr-measles-igg-mumps-igg-rubella-igg.png",
  "ogtt 0' 120'": "md-kit-ogtt-0-120.png",
  "ogtt 0' 60' 120'": "md-kit-ogtt-0-60-120.png",
  "pediatric profile i": "md-kit-pediatric-profile-i.png",
  "pediatric profile ii": "md-kit-pediatric-profile-ii.png",
  "polycystic ovary syndrome profile i":
    "md-kit-polycystic-ovary-syndrome-profile-i.png",
  "polycystic ovary syndrome profile ii":
    "md-kit-polycystic-ovary-syndrome-profile-ii.png",
  "pre operation profile": "md-kit-pre-operation-profile.png",
  "rheumatoid profile i": "md-kit-rheumatoid-profile-i.png",
  "rheumatoid profile ii": "md-kit-rheumatoid-profile-ii.png",
  "risk of ovarian malignancy algorithm (roma)":
    "md-kit-risk-of-ovarian-malignancy-algorithm-roma.png",
  "sexual health profile advanced": "md-kit-sexual-health-profile-advanced.png",
  "sexual health profile i - female":
    "md-kit-sexual-health-profile-i-female.png",
  "sexual health profile i - male": "md-kit-sexual-health-profile-i-male.png",
  "sexual health profile ii - female":
    "md-kit-sexual-health-profile-ii-female.png",
  "sexual health profile ii - male": "md-kit-sexual-health-profile-ii-male.png",
  "sexual health profile iii - female":
    "md-kit-sexual-health-profile-iii-female.png",
  "sexual health profile iii - male":
    "md-kit-sexual-health-profile-iii-male.png",
  "sexual health profile iv - female":
    "md-kit-sexual-health-profile-iv-female.png",
  "sexual health profile iv - male": "md-kit-sexual-health-profile-iv-male.png",
  "sexual health profile premium - female":
    "md-kit-sexual-health-profile-premium-female.png",
  "sexual health profile premium - male":
    "md-kit-sexual-health-profile-premium-male.png",
  "sexual health profile premium plus - female":
    "md-kit-sexual-health-profile-premium-plus-female.png",
  "sexual health profile premium plus - male":
    "md-kit-sexual-health-profile-premium-plus-male.png",
  "sexual health profile v - female":
    "md-kit-sexual-health-profile-v-female.png",
  "sexual health profile v - male": "md-kit-sexual-health-profile-v-male.png",
  "short biochemistry & haematology profile":
    "md-kit-short-biochemistry-haematology-profile.png",
  "short biochemistry profile": "md-kit-short-biochemistry-profile.png",
  "sti i pcr (polymerase chain reaction)":
    "md-kit-sti-i-pcr-polymerase-chain-reaction.png",
  "sti ii pcr (polymerase chain reaction)":
    "md-kit-sti-ii-pcr-polymerase-chain-reaction.png",
  "sti pcr iii": "md-kit-sti-pcr-iii.png",
  "stool for ova, cysts and parasites":
    "md-kit-stool-for-ova-cysts-and-parasites.png",
  "testicular tumor profile": "md-kit-testicular-tumor-profile.png",
  "testosterone check (testosterone & shbg)":
    "md-kit-testosterone-check-testosterone-shbg.png",
  "thyroid antibodies": "md-kit-thyroid-antibodies.png",
  "thyroid profile ii (incl. tg ab)":
    "md-kit-thyroid-profile-ii-incl-tg-ab.png",
  "thyroid profile ii (incl. tpo ab)":
    "md-kit-thyroid-profile-ii-incl-tpo-ab.png",
  "thyroid profile iii": "md-kit-thyroid-profile-iii.png",
  "thyroid profile iv": "md-kit-thyroid-profile-iv.png",
  "thyroid profile v": "md-kit-thyroid-profile-v.png",
  "torch profile": "md-kit-torch-profile.png",
  "urea & electrolytes profile": "md-kit-urea-electrolytes-profile.png",
  "urine examination & culture": "md-kit-urine-examination-culture.png",
  "viral early detection": "md-kit-viral-early-detection.png",
  "viral screen": "md-kit-viral-screen.png",
  "viral screen ii": "md-kit-viral-screen-ii.png",
  "vitamin screen": "md-kit-vitamin-screen.png",
  "abdominal health": "md-kit-abdominal-health.png",
  alex3: "md-kit-alex3.png",
  allergy: "md-kit-allergy.png",
  "bodybuilder profile": "md-kit-bodybuilder-profile.png",
  "cardiovascular screen": "md-kit-cardiovascular-screen.png",
  "chlamydia trachomatis / neisseria gonorrhoea pcr":
    "md-kit-chlamydia-trachomatis-neisseria-gonorrhoea-pcr.png",
  "comprehensive profile plus premium report":
    "md-kit-comprehensive-profile-plus-premium-report.png",
  "demodex spp. microscopy": "md-kit-demodex-spp-microscopy.png",
  "detox profile": "md-kit-detox-profile.png",
  "detox profile plus": "md-kit-detox-profile-plus.png",
  "diabetes profile i": "md-kit-diabetes-profile-i.png",
  "full health assessment – men": "md-kit-full-health-assessment-men.png",
  "full health assessment – women": "md-kit-full-health-assessment-women.png",
  "gardnerella vaginalis pcr": "md-kit-gardnerella-vaginalis-pcr.png",
  "gastrointestinal screen - viruses":
    "md-kit-gastrointestinal-screen-viruses.png",
  "gastrointestinal screen – bacteria and parasites":
    "md-kit-gastrointestinal-screen-bacteria-and-parasites.png",
  "gastrointestinal screen – stool culture (pcr)":
    "md-kit-gastrointestinal-screen-stool-culture-pcr.png",
  glutathione: "md-kit-glutathione.png",
  "hair loss profile": "md-kit-hair-loss-profile.png",
  "health screening profile": "md-kit-health-screening-profile.png",
  "kidney profile": "md-kit-kidney-profile.png",
  "longevity ultimate tracker": "md-kit-longevity-ultimate-tracker.png",
  "lymphocyte subsets (cd57)": "md-kit-lymphocyte-subsets-cd57.png",
  "men's essentials": "md-kit-men-s-essentials.png",
  "men's essentials plus": "md-kit-men-s-essentials-plus.png",
  "menstrual cycle and ovulation control":
    "md-kit-menstrual-cycle-and-ovulation-control.png",
  "metabolic panel": "md-kit-metabolic-panel.png",
  "mycoplasma / ureaplasma pcr": "md-kit-mycoplasma-ureaplasma-pcr.png",
  "nk cells cytotoxicity assay": "md-kit-nk-cells-cytotoxicity-assay.png",
  "nutritional status": "md-kit-nutritional-status.png",
  "prostate profile": "md-kit-prostate-profile.png",
  "quantitative faecal immunochemical test (qfit)":
    "md-kit-quantitative-faecal-immunochemical-test-qfit.png",
  serotonin: "md-kit-serotonin.png",
  sputum: "md-kit-sputum.png",
  "stool culture / bacteria pcr": "md-kit-stool-culture-bacteria-pcr.png",
  "testosterone profile": "md-kit-testosterone-profile.png",
  "testosterone – key markers": "md-kit-testosterone-key-markers.png",
  thyroid: "md-kit-thyroid.png",
  "thyroid profile i": "md-kit-thyroid-profile-i.png",
  "weight loss / glp-1 profile": "md-kit-weight-loss-glp-1-profile.png",
  "weight loss / glp-1 profile plus":
    "md-kit-weight-loss-glp-1-profile-plus.png",
  "women's hormones": "md-kit-women-s-hormones.png",
  "women's hormones plus": "md-kit-women-s-hormones-plus.png",
  "youth vitamins": "md-kit-youth-vitamins.png",
  zonulin: "md-kit-zonulin.png",
};

/** Designed kit box for a Medical Diagnosis test with no working product photo, if one exists. */
export function medicalDiagnosisKitBox(testName: string): string | null {
  const file =
    KIT_FILES[
      testName
        .trim()
        .toLowerCase()
        .replace(/\u2019/g, "'")
    ];
  if (!file) return null;
  return (
    pointers[`../assets/providers/medical-diagnosis-kits/${file}.asset.json`]
      ?.url ?? null
  );
}
