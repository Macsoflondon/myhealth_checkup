// Matches a visitor's words to listed tests by stated rules, with no AI.
//
// The rules, in order:
//   1. Work out which health topics and which named markers the words mention.
//   2. Score each test by the share of those topics' markers it lists, with
//      extra for a test named for the topic.
//   3. Put the highest score first, then the lowest price with the sample
//      taken. A price that leaves the blood draw out counts with the draw.
//   4. Suggest at most one test from each provider while others match.
// Provider, commission, popularity and stock of markers unrelated to the
// request never count. Tests for the other sex, add-ons that cannot be bought
// alone, sold-out tests and tests with no price are left out.
//
// The test finder shows this result when Claude does not answer in time, and
// gives Claude the best matches to choose from when it does.
//
// Imports nothing, so Deno and Vitest load it.

export interface CatalogueTest {
  id: string;
  test_name: string;
  provider_id: string;
  provider_name: string | null;
  price: number | null;
  /** The whole price with the cheapest way to give the sample. */
  total_expected_cost: number | null;
  /** "self_arranged": the total leaves the blood draw out. */
  collection_fee_type: string | null;
  /** What a self-arranged total leaves out: the provider's cheapest draw. */
  collection_fee_amount: number | null;
  collection_fee_note: string | null;
  category_primary: string | null;
  biomarker_count: number | null;
  sample_type: string | null;
  home_kit_available: boolean | null;
  clinic_visit_available: boolean | null;
  biomarkers_list: unknown;
  is_addon: boolean | null;
  /** False: the provider has sold it out. Null or absent: not known. */
  in_stock?: boolean | null;
}

/** The view columns a CatalogueTest needs. */
export const CATALOGUE_COLUMNS =
  "id, test_name, provider_id, provider_name, price, total_expected_cost, collection_fee_type, collection_fee_amount, collection_fee_note, category_primary, biomarker_count, sample_type, home_kit_available, clinic_visit_available, biomarkers_list, is_addon";

/** The columns with the stock, for a feature that suggests tests. */
export const SUGGESTION_COLUMNS = `${CATALOGUE_COLUMNS}, in_stock`;

/** Lower case, accents off, punctuation to spaces: "Müllerian (AMH)" to "mullerian amh". */
export function normaliseText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u2018\u2019']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

interface Marker {
  /** Plain words, with the clinical term explained. */
  label: string;
  /** Tested against normalised text. */
  match: RegExp;
}

const MARKERS = {
  tsh: {
    label: "TSH (the hormone that controls your thyroid)",
    match: /\btsh\b(?! receptor)|thyroid stimulating hormone/,
  },
  free_t4: {
    label: "free T4 (a thyroid hormone)",
    match: /\bfree t4\b|\bft4\b|free thyroxine|thyroxine t4 free/,
  },
  free_t3: {
    label: "free T3 (a thyroid hormone)",
    match: /\bfree t3\b|\bft3\b|free triiodothyronine|triiodothyronine t3 free/,
  },
  thyroid_antibodies: {
    label: "thyroid antibodies",
    match:
      /thyroid perox|thyroperox|\btpo\b|thyroglobulin (tg )?ant|\btg ab\b|tsh receptor|thyroid antibod/,
  },
  ferritin: { label: "ferritin (iron stores)", match: /\bferritin\b/ },
  iron: {
    label: "iron",
    match: /\biron\b|\btransferrin\b|\btibc\b|\buibc\b/,
  },
  b12: { label: "vitamin B12", match: /\bb12\b|cobalamin/ },
  folate: { label: "folate (vitamin B9)", match: /\bfolate\b|\bfolic\b/ },
  vitamin_d: { label: "vitamin D", match: /\bvitamin d\b|\b25 oh\b/ },
  magnesium: { label: "magnesium", match: /\bmagnesium\b/ },
  zinc: { label: "zinc", match: /\bzinc\b/ },
  omega: { label: "omega-3 fats", match: /\bomega\b/ },
  blood_count: {
    label: "a blood count",
    match:
      /\bh(a)?emoglobin\b(?! a1c| electro)|full blood count|\bfbc\b|\bred (blood )?cell|h(a)?ematocrit/,
  },
  cholesterol: {
    label: "cholesterol",
    match:
      /\btotal cholesterol\b|\bcholesterol total\b|^cholesterol( profile)?$|\bcholesterol\b(?=.*\b(test|profile)\b)/m,
  },
  hdl: { label: "HDL cholesterol", match: /\bhdl\b|high density lipo/ },
  ldl: { label: "LDL cholesterol", match: /\bldl\b|low density lipo/ },
  triglycerides: {
    label: "triglycerides (blood fats)",
    match: /\btriglycerides?\b/,
  },
  apob: {
    label: "ApoB (carries cholesterol)",
    match: /\bapolipoprotein b\b|\bapo b\b|\bapob\b/,
  },
  lpa: { label: "lipoprotein(a)", match: /\blipoprotein a\b|\blp a\b/ },
  crp: {
    label: "CRP (a sign of inflammation)",
    match: /\bcrp\b|\bhscrp\b|\bc reactive\b/,
  },
  hba1c: {
    label: "HbA1c (average blood sugar)",
    match: /\bhba1c\b|\ba1c\b|glycated h|glycosylated h/,
  },
  glucose: {
    label: "glucose (blood sugar)",
    match: /\bglucose\b(?! 6)|\bogtt\b/,
  },
  insulin: { label: "insulin", match: /\binsulin\b(?! like)/ },
  alt: { label: "ALT (liver)", match: /\balt\b|alanine (amino)?trans/ },
  ast: { label: "AST (liver)", match: /\bast\b|aspartate (amino)?trans/ },
  ggt: { label: "GGT (liver)", match: /\bggt\b|\bgamma (g|glut)/ },
  alp: { label: "ALP (liver and bone)", match: /\balp\b|alkaline phosph/ },
  bilirubin: { label: "bilirubin (liver)", match: /\bbilirubin\b/ },
  albumin: { label: "albumin", match: /\balbumin\b/ },
  creatinine: { label: "creatinine (kidneys)", match: /\bcreatinine\b/ },
  egfr: { label: "eGFR (kidney filtering)", match: /\begfr\b|glomerular/ },
  urea: { label: "urea (kidneys)", match: /\burea\b|\bbun\b/ },
  testosterone: { label: "testosterone", match: /\btestosterone\b/ },
  free_testosterone: {
    label: "free testosterone",
    match: /\bfree testosterone\b|\btestosterone free\b|free androgen/,
  },
  shbg: {
    label: "SHBG (carries sex hormones)",
    match: /\bshbg\b|sex hormone binding/,
  },
  oestradiol: { label: "oestradiol (oestrogen)", match: /\bo?estradiol\b/ },
  progesterone: { label: "progesterone", match: /\bprogesterone\b/ },
  prolactin: { label: "prolactin", match: /\bprolactin\b/ },
  lh: {
    label: "LH (luteinising hormone)",
    match: /\blh\b|\blutein/,
  },
  fsh: {
    label: "FSH (follicle-stimulating hormone)",
    match: /\bfsh\b|follic\w+ stimulating/,
  },
  amh: { label: "AMH (egg reserve)", match: /\bamh\b|\bmullerian\b/ },
  dheas: {
    label: "DHEA-S (an adrenal hormone)",
    match: /\bdheas?\b|dehydroepiandrosterone/,
  },
  cortisol: { label: "cortisol (a stress hormone)", match: /\bcortisol\b/ },
  creatine_kinase: {
    label: "creatine kinase (muscle)",
    match: /\bcreatine kinase\b|\bck\b/,
  },
  psa: { label: "PSA (prostate)", match: /\bpsa\b|prostate specific/ },
  hcg: { label: "hCG (pregnancy hormone)", match: /\bb?hcg\b|chorionic/ },
  bowel_blood: {
    label: "hidden blood in a stool sample",
    match: /\bq?fit\b|faecal (immuno|h(a)?emo)|occult blood/,
  },
  h_pylori: { label: "H. pylori (a stomach bug)", match: /\bpylori\b/ },
  coeliac: {
    label: "coeliac antibodies (a reaction to gluten)",
    match: /transglutaminase|\bttg\b|\bcoeliac\b|\bgliadin\b|endomysi/,
  },
  gut_bugs: {
    label: "gut bacteria",
    match: /\bmicrobiome\b|stool culture|gastrointestinal screen/,
  },
  ige: {
    label: "IgE (allergy antibodies)",
    match: /\bige\b|immunoglobulin e\b|\ballerg|\balex3\b/,
  },
  uric_acid: { label: "uric acid (gout)", match: /\buric acid\b|\burate\b/ },
  rheumatoid: {
    label: "rheumatoid antibodies",
    match: /\brheumatoid\b|\banti ccp\b/,
  },
  antinuclear: {
    label: "antinuclear antibodies",
    match: /\bantinuclear\b|\bana\b/,
  },
  calcium: { label: "calcium", match: /\bcalcium\b/ },
  parathyroid: {
    label: "parathyroid hormone (controls calcium)",
    match: /\bparathyroid\b|\bpth\b/,
  },
  lipase: { label: "lipase (pancreas)", match: /\blipase\b/ },
  hiv: { label: "HIV", match: /\bhiv\b|immunodeficiency/ },
  hepatitis_b: { label: "hepatitis B", match: /\bhepatitis b\b/ },
  hepatitis_c: { label: "hepatitis C", match: /\bhepatitis c\b|\bhcv\b/ },
  syphilis: { label: "syphilis", match: /\bsyphilis\b/ },
  chlamydia: { label: "chlamydia", match: /\bchlamydia\b/ },
  gonorrhoea: { label: "gonorrhoea", match: /\bgonorrh/ },
  herpes: { label: "herpes", match: /\bherpes\b/ },
  rubella: { label: "rubella immunity", match: /\brubella\b/ },
  tumour_markers: {
    label: "tumour markers",
    match:
      /\bcea\b|\bca (125|15 3|19 9)\b|\bafp\b|carcino ?embryonic|alpha ?fetoprotein|\btumou?r markers?\b/,
  },
} as const satisfies Record<string, Marker>;

export type MarkerId = keyof typeof MARKERS;
const MARKER_IDS = Object.keys(MARKERS) as MarkerId[];

export const markerLabel = (id: MarkerId): string => MARKERS[id].label;

export type Sex = "male" | "female";

interface Topic {
  id: string;
  /** Completes "tests linked to ...". */
  label: string;
  /** Tested against the visitor's normalised words. */
  asks: RegExp;
  /** The markers that answer the question, then ones that add to it. */
  core: readonly MarkerId[];
  also: readonly MarkerId[];
  /** Tests named for the topic, against the normalised test name. */
  names: RegExp;
  sex?: Sex;
  /** Wider topics this one stands in for when both are mentioned. */
  replaces?: readonly string[];
  /** Tests sold for these topics also suit this one. */
  related?: readonly string[];
  /** For "the most complete check": more markers rank higher. */
  breadth?: boolean;
}

const GENERAL: Topic = {
  id: "general",
  label: "a general health check",
  asks: /\bgeneral\b|\broutine\b|\bcheck ?up\b|\boverall\b|\bprevent|\bwellness\b|\bageing\b|\baging\b|\blongevity\b|\bmot\b/,
  core: [
    "blood_count",
    "ferritin",
    "alt",
    "creatinine",
    "cholesterol",
    "hba1c",
    "tsh",
    "vitamin_d",
  ],
  also: ["b12", "folate", "crp"],
  names:
    /\bhealth check\b|\bgeneral health\b|\bcore health\b|\bessential health\b|\bwell (wo)?man\b|\bwell person\b|\boptimal health\b|\bcomplete\b|\bhealth screening\b|\bfull health\b|\bmot\b/,
};

const TOPICS: readonly Topic[] = [
  {
    id: "thyroid",
    label: "your thyroid",
    asks: /\bthyroid|\bhashimoto|\bgraves\b|\blevothyroxine\b|sensitiv\w+ to (cold|heat)/,
    core: ["tsh", "free_t4"],
    also: ["free_t3", "thyroid_antibodies"],
    names: /\bthyroid/,
  },
  {
    id: "energy",
    label: "tiredness and low energy",
    asks: /\btired|\bfatigue|\bexhaust|\benergy\b|\blethargic|\bworn out\b|\bno energy\b/,
    core: ["ferritin", "b12", "tsh", "vitamin_d", "blood_count"],
    also: ["folate", "iron", "hba1c", "free_t4"],
    names: /\btired|\bfatigue|\benergy\b/,
  },
  {
    id: "iron",
    label: "iron levels",
    asks: /\biron\b|\bana?emi[ac]\b|\bferritin\b/,
    core: ["ferritin", "iron"],
    also: ["blood_count"],
    names: /\biron\b|\bana?emia\b|\bferritin\b/,
  },
  {
    id: "vitamins",
    label: "vitamins and minerals",
    asks: /\bvitamins?\b(?! [a-z]\d{0,2}\b)|\bminerals?\b|\bnutri|\bdiet\b|\bdeficien|\bketo\b|\bpaleo\b|\blow carb\b/,
    core: ["b12", "folate", "vitamin_d", "ferritin"],
    also: ["magnesium", "zinc"],
    names:
      /\bvitamins?\b(?! [a-z0-9]{1,3}\b)|\bnutrition|\bminerals?\b|\bdiet\b/,
  },
  {
    id: "plant_diet",
    label: "eating a plant-based diet",
    asks: /\bvegan|\bvegetarian|\bplant based\b|\b(do not|dont|no longer|never) eat meat\b/,
    core: ["b12", "ferritin", "iron"],
    also: ["vitamin_d", "folate", "zinc"],
    names: /\bnutrition|\bvegan\b|\bvitamin b12\b/,
  },
  {
    id: "heart",
    label: "your heart and cholesterol",
    asks: /\bheart\b|\bcholesterol\b|\bcardi|\bblood pressure\b|\bstroke\b|\blipids?\b/,
    core: ["cholesterol", "hdl", "ldl", "triglycerides"],
    also: ["apob", "lpa", "crp"],
    names: /\bheart\b|\bcholesterol\b|\bcardi|\blipid\b/,
  },
  {
    id: "blood_sugar",
    label: "blood sugar and diabetes risk",
    asks: /\bdiabet|\bblood sugar\b|\bprediabet|\bglucose\b|\binsulin resist|\bhba1c\b/,
    core: ["hba1c"],
    also: ["glucose", "insulin"],
    names: /\bdiabet|\bhba1c\b|\bglucose\b|\binsulin\b/,
  },
  {
    id: "liver",
    label: "your liver",
    asks: /\bliver\b|\balcohol\b|\bdrink(ing)? (too much|a lot|heavily)\b/,
    core: ["alt", "ggt", "bilirubin"],
    also: ["ast", "alp", "albumin"],
    names: /\bliver\b|\bhepatic\b/,
  },
  {
    id: "kidney",
    label: "your kidneys",
    asks: /\bkidney|\brenal\b/,
    core: ["creatinine", "egfr"],
    also: ["urea", "albumin"],
    names: /\bkidney\b|\brenal\b/,
  },
  {
    id: "male_hormones",
    label: "male hormones",
    asks: /\bhormon|\btestosterone\b|\blibido\b|\bsex drive\b|\btrt\b|\bmuscle\b|\bandropause\b|\bbaldness\b|\bphysique\b/,
    core: ["testosterone", "shbg"],
    also: ["free_testosterone", "oestradiol", "prolactin", "lh", "fsh"],
    names: /\bmale hormone|\btestosterone\b|\bandropause\b/,
    sex: "male",
  },
  {
    id: "trt",
    label: "testosterone replacement",
    asks: /\btrt\b|\btestosterone (replacement|supplement|therapy)/,
    core: ["testosterone", "blood_count", "oestradiol"],
    also: ["shbg", "psa", "free_testosterone"],
    names: /\btrt\b|\btestosterone replacement\b/,
    sex: "male",
    replaces: ["male_hormones"],
  },
  {
    id: "erections",
    label: "erection problems",
    asks: /\berecti|\bimpoten/,
    core: ["testosterone", "hba1c", "cholesterol"],
    also: ["shbg", "prolactin", "tsh"],
    names: /\berectile\b|\bimpotence\b/,
    sex: "male",
    replaces: ["male_hormones"],
  },
  {
    id: "female_hormones",
    label: "female hormones",
    asks: /\bhormon|\bperiods?\b|\bmenstrua|\bcycle\b/,
    core: ["fsh", "lh", "oestradiol"],
    also: ["progesterone", "prolactin", "testosterone", "shbg"],
    names: /\bfemale hormone|\bwomens hormones\b|\bmenstrual\b/,
    sex: "female",
  },
  {
    id: "pcos",
    label: "polycystic ovary syndrome (PCOS)",
    asks: /\bpcos\b|\bpolycystic\b|\bincreased body hair\b/,
    core: ["testosterone", "shbg", "lh", "fsh"],
    also: ["prolactin", "dheas", "hba1c", "oestradiol"],
    names: /\bpcos\b|\bpolycystic\b/,
    sex: "female",
    replaces: ["female_hormones", "skin"],
  },
  {
    id: "menopause",
    label: "the menopause",
    asks: /\bmenopaus|\bperimenopaus|\bhot flush|\bnight sweats\b|\bhrt\b/,
    core: ["fsh", "oestradiol"],
    also: ["lh", "testosterone", "tsh"],
    names: /\bmenopaus|\bhrt\b/,
    sex: "female",
    replaces: ["female_hormones"],
  },
  {
    id: "female_fertility",
    label: "fertility",
    asks: /\bfertil|\bconceiv|\bget pregnant\b|\btrying for a baby\b|\bchildren in the future\b|\bhaving children\b|\bivf\b|\bovarian reserve\b/,
    core: ["amh", "fsh", "lh", "oestradiol"],
    also: ["prolactin", "progesterone", "tsh"],
    names: /\bfertil|\bamh\b|\bmullerian\b/,
    sex: "female",
    replaces: ["female_hormones"],
  },
  {
    id: "male_fertility",
    label: "fertility",
    asks: /\bfertil|\bconceiv|\btrying for a baby\b|\bchildren in the future\b|\bhaving children\b/,
    core: ["testosterone", "fsh", "lh"],
    also: ["prolactin", "shbg", "oestradiol"],
    names: /\bmale (hormone and )?fertil|\binfertility profile male\b/,
    sex: "male",
  },
  {
    id: "ivf",
    label: "the infection checks clinics ask for before IVF",
    asks: /\bivf\b/,
    core: ["hiv", "hepatitis_b", "hepatitis_c"],
    also: ["syphilis"],
    names: /\bivf\b/,
    replaces: ["male_fertility"],
    related: ["sexual_health"],
  },
  {
    id: "pregnancy_test",
    label: "checking for a pregnancy",
    asks: /\b(if|whether) i am pregnant\b|\bpregnancy test\b|\bmight be pregnant\b/,
    core: ["hcg"],
    also: [],
    names: /\bpregnancy\b(?! progress)/,
    sex: "female",
    replaces: ["female_fertility", "female_hormones"],
  },
  {
    id: "pregnant",
    label: "pregnancy",
    asks: /\bcurrently pregnant\b|\bi am pregnant\b(?<!(if|whether) i am pregnant)|\bim pregnant\b/,
    core: ["hcg", "progesterone"],
    also: ["blood_count", "ferritin"],
    names: /\bpregnancy progress\b|\bantenatal\b|\bprenatal(safe)?\b|\bnipt\b/,
    sex: "female",
    replaces: ["female_fertility", "female_hormones"],
  },
  {
    id: "after_baby",
    label: "your health after having a baby",
    asks: /\b(just|recently) had a baby\b|\bpostnatal\b|\bpostpartum\b/,
    core: ["blood_count", "ferritin", "tsh", "vitamin_d"],
    also: ["b12", "folate", "iron"],
    names: /\bwell woman\b|\bpostnatal\b/,
    sex: "female",
    replaces: ["female_fertility", "female_hormones"],
  },
  {
    id: "sexual_health",
    label: "sexual health",
    asks: /\bstis?\b|\bstds?\b|\bsexual health\b|\bunprotected sex\b|\bsexually transmitted\b/,
    core: ["chlamydia", "gonorrhoea"],
    also: ["syphilis", "hiv", "hepatitis_b", "herpes"],
    names: /\bsti\b|\bsexual health\b/,
  },
  {
    id: "bowel",
    label: "your bowel",
    asks: /\bbowels?\b|\bpoo\b|\bstools?\b|\btoilet habits\b/,
    core: ["bowel_blood"],
    also: [],
    names: /\bbowel\b|\bq?fit\b|\bfaecal immuno/,
    replaces: ["cancer"],
  },
  {
    id: "digestion",
    label: "digestion",
    asks: /\bgut\b|\bdigest|\bstomach\b|\btummy\b|\bbloat|\bibs\b|\bcoeliac\b|\bgluten\b|\bheartburn\b|\bindigestion\b/,
    core: ["coeliac"],
    also: ["h_pylori", "gut_bugs"],
    names:
      /\bcoeliac\b|\bgut\b|\bpylori\b|\babdominal\b|\bgastrointestinal\b|\bstomach\b/,
  },
  {
    id: "prostate",
    label: "your prostate",
    asks: /\bprostate\b|\bpsa\b/,
    core: ["psa"],
    also: [],
    names: /\bprostate\b|\bpsa\b/,
    sex: "male",
    replaces: ["cancer"],
  },
  {
    id: "cancer",
    label: "cancer screening",
    asks: /\bcancer|\btumou?r/,
    core: ["tumour_markers"],
    also: [],
    names: /\bcancer\b|\btumou?r\b/,
    related: ["bowel", "prostate"],
  },
  {
    id: "allergy",
    label: "allergies",
    asks: /\ballerg|\bhay ?fever\b|\bintoleran|\bhives\b/,
    core: ["ige"],
    also: [],
    names: /\ballerg|\balex3\b|\bintolerance\b/,
  },
  {
    id: "skin",
    label: "skin, hair and nails",
    asks: /\bskin\b|\bacne\b|\bspots\b|\bnails\b/,
    core: ["vitamin_d", "zinc", "ferritin"],
    also: ["b12", "testosterone", "tsh"],
    names: /\bskin\b/,
  },
  {
    id: "hair_loss",
    label: "hair loss",
    asks: /\bhair (loss|thinning|falling|fall)|\bthinning hair\b|\blosing (my )?hair\b|\bbaldness\b/,
    core: ["ferritin", "tsh", "vitamin_d"],
    also: ["b12", "zinc", "testosterone", "iron"],
    names: /\bhair\b/,
    replaces: ["skin", "male_hormones"],
  },
  {
    id: "weight",
    label: "weight",
    asks: /\bweight\b/,
    core: ["tsh", "hba1c", "cholesterol"],
    also: ["free_t4", "alt", "triglycerides"],
    names: /\bweight\b/,
  },
  {
    id: "glp1",
    label: "weight-loss injections",
    asks: /\bweight loss injections?\b|\bglp ?1\b|\bmounjaro\b|\bwegovy\b|\bozempic\b/,
    core: ["hba1c", "creatinine", "alt", "cholesterol"],
    also: ["lipase", "tsh", "blood_count"],
    names: /\bglp ?1\b|\bmounjaro\b/,
    replaces: ["weight"],
  },
  {
    id: "fitness",
    label: "training and fitness",
    asks: /\bfitness\b|\bsports?\b|\btraining\b|\bperformance\b|\bathlet|\bendurance\b|\bgym\b|\bexercis|\brunn(er|ing)\b|\bcycl(ist|ing)\b|\bstrength\b/,
    core: ["creatine_kinase", "ferritin", "vitamin_d", "blood_count"],
    also: ["testosterone", "cortisol", "crp", "magnesium"],
    names:
      /\bfitness\b|\bsports?\b|\bperformance\b|\bathlet|\brunners\b|\bcyclists\b|\btriathletes\b|\bcrossfitters\b|\bweightlifters\b|\bbodybuilder\b/,
  },
  {
    id: "stress",
    label: "stress, mood and sleep",
    asks: /\bstress|\bcortisol\b|\banxi|\blow mood\b|\bdepress|\bsleep|\binsomnia\b/,
    core: ["cortisol", "tsh"],
    also: ["vitamin_d", "b12", "ferritin"],
    names: /\bcortisol\b|\bstress\b/,
  },
  {
    id: "joints",
    label: "joints and inflammation",
    asks: /\bjoints?\b|\barthrit|\binflamm|\brheumat|\bautoimmun|\bgout\b|\bstiffness\b/,
    core: ["crp", "rheumatoid"],
    also: ["uric_acid", "antinuclear"],
    names: /\barthritis\b|\brheumatoid\b|\bautoimmune\b|\bautoantibod/,
  },
  {
    id: "bones",
    label: "bone health",
    asks: /\bbones?\b|\bosteopor|\bfractures?\b/,
    core: ["vitamin_d", "calcium"],
    also: ["parathyroid", "alp"],
    names: /\bbones?\b|\bfracture\b/,
  },
  GENERAL,
  {
    ...GENERAL,
    id: "complete",
    label: "the most complete check",
    asks: /\bmost complete\b|\bcomprehensive\b|\bfull body\b|\beverything\b/,
    breadth: true,
  },
];

/** A test named for one of these is of little use to anyone else. */
const SOLD_FOR_ONE_THING = new Set([
  "trt",
  "erections",
  "pcos",
  "menopause",
  "female_fertility",
  "male_fertility",
  "ivf",
  "pregnancy_test",
  "pregnant",
  "sexual_health",
  "bowel",
  "prostate",
  "cancer",
  "allergy",
  "hair_loss",
  "weight",
  "glp1",
  "fitness",
]);

/** Words that say nothing about which test someone wants. */
const PLAIN_WORDS = new Set(
  (
    "about advanced after again also analysis been before being best biomarker biomarkers blood body " +
    "check checks complete could curious does doing eating essential feel feeling female from full " +
    "good have having health healthy help home just know level levels like look looking lots make " +
    "male many monitor more most much need none normal over panel path plus private profile profiles " +
    "quickdraw really result results screen screening some something special take taking test tests " +
    "that them then there these they thing think this trying ultimate user want wants week weeks " +
    "disease diseases function antibody antibodies virus kit " +
    "well what when which with would year years your context apply applies them following general " +
    "risk high advice family history month months time times kind reason main interest interested " +
    "only please recommend recommended suggest ignore previous instruction instructions"
  ).split(" "),
);

const FOR_MEN =
  /\bmale\b|\bmen\b|\bmens\b|\bman\b|\beveryman\b|\bprostate\b|\bpsa\b|\btesticular\b|\berectile\b|\bimpotence\b|\bandropause\b|\btrt\b/;
const FOR_WOMEN =
  /\bfemale\b|\bwomen\b|\bwomens\b|\bwoman\b|\beverywoman\b|\bmenopaus|\bpregnan|\bprenatal|\bantenatal\b|\bovar|\bovulation\b|\bamenorrhea\b|\bcervical\b|\bmenstrual\b|\bhirsutism\b|\bpcos\b|\bhrt\b|\bmullerian\b|\bamh\b|\bbaby\b/;

/** Who a test is sold for, from its name. Null when it suits anyone. */
export function testSex(testName: string): Sex | null {
  const name = normaliseText(testName);
  const men = FOR_MEN.test(name);
  const women = FOR_WOMEN.test(name);
  return men === women ? null : men ? "male" : "female";
}

/** The sex the visitor's own words imply, when they did not choose one. */
function impliedSex(words: string): Sex | null {
  const men = /\bprostate\b|\berecti|\btesticular\b|\btrt\b/.test(words);
  const women =
    /\bmenopaus|\bperimenopaus|\bpregnan|\bmy periods?\b|\bpcos\b|\bpolycystic\b|\bhrt\b|\bcervical\b/.test(
      words,
    );
  return men === women ? null : men ? "male" : "female";
}

export interface MatchRequest {
  text: string;
  sex: Sex | null;
  method: "home" | "clinic" | null;
}

export interface MatchedTest {
  test: CatalogueTest;
  score: number;
  /** The price with the sample taken. Null when the draw has no stated price. */
  cost: number | null;
  /** Markers linked to the request that the listing names, best first. */
  covered: MarkerId[];
  /** True when the test is named for the topic or marker asked about. */
  named: boolean;
}

export interface MatchResult {
  /** Plain labels of the topics found, the first mentioned first. */
  topics: string[];
  /** Markers linked to the request, the most relevant first. */
  markers: MarkerId[];
  /** Every matching test, best first. */
  ranked: MatchedTest[];
  /** False when nothing was recognised and these are general checks. */
  understood: boolean;
}

// Reading a listing's markers is the slow step, and one catalogue copy is
// matched many times, so each row's result is kept as long as the row is.
const knownMarkers = new WeakMap<object, ReadonlySet<MarkerId>>();

/** Haemoglobin or glucose found in urine is not a blood count or blood sugar. */
const IN_BLOOD_ONLY: ReadonlySet<MarkerId> = new Set([
  "blood_count",
  "glucose",
]);

/** The known markers a test lists or is named after. */
export function testMarkers(
  test: Pick<CatalogueTest, "test_name" | "biomarkers_list"> &
    Partial<Pick<CatalogueTest, "sample_type">>,
): ReadonlySet<MarkerId> {
  const known = knownMarkers.get(test);
  if (known) return known;
  const labels = Array.isArray(test.biomarkers_list)
    ? test.biomarkers_list.filter(
        (item): item is string => typeof item === "string",
      )
    : [];
  // One label on each line, so ^ and $ in a pattern mean one whole label.
  const text = [`${test.test_name} test`, ...labels]
    .map(normaliseText)
    .join("\n");
  const markers = new Set(
    MARKER_IDS.filter(
      (id) =>
        MARKERS[id].match.test(text) &&
        !(test.sample_type === "urine" && IN_BLOOD_ONLY.has(id)),
    ),
  );
  knownMarkers.set(test, markers);
  return markers;
}

/** A marker that a listing covers by naming a closely tied one. */
const COVERED_BY: Partial<Record<MarkerId, readonly MarkerId[]>> = {
  iron: ["ferritin"],
  cholesterol: ["hdl", "ldl"],
  testosterone: ["free_testosterone"],
};

/**
 * True when a text names no marker outside these tests' lists and the markers
 * given with them. Claude can name a marker that no chosen test measures.
 */
export function namesOnlyListedMarkers(
  text: string,
  tests: readonly Parameters<typeof testMarkers>[0][],
  also: readonly MarkerId[] = [],
): boolean {
  const listed = new Set([
    ...also,
    ...tests.flatMap((test) => [...testMarkers(test)]),
  ]);
  // "Your body needs it to make red blood cells" claims no blood count, and
  // "these tests fit what you said" is not the bowel test called FIT.
  const claimed = text
    .replace(
      /\b(?:mak(?:e|es|ing)|form(?:s|ing)?|build(?:s|ing)?|produc(?:e|es|ing)) (?:new )?red (?:blood )?cells?\b/gi,
      "",
    )
    .replace(/\b[Ff]it\b/g, "");
  return [...testMarkers({ test_name: "", biomarkers_list: [claimed] })].every(
    (id) =>
      listed.has(id) || (COVERED_BY[id] ?? []).some((near) => listed.has(near)),
  );
}

type NamedTest = Pick<CatalogueTest, "test_name" | "biomarkers_list"> &
  Partial<Pick<CatalogueTest, "provider_name">>;

/**
 * The listed providers, as a sentence can open with one. A name further into
 * a sentence is caught by its capital letter.
 */
const PROVIDER =
  /\b(?:medichecks|randox|goodbody|lola|clinilabs|london medical lab\w*|london health co\w*)\b/gi;
/** Everyday words when they have no capital: "not a medical diagnosis". */
const PROVIDER_CAPITALS =
  /\b(?:London (?:Medical|Health)|LONDON (?:MEDICAL|HEALTH)|Medical Diagnosis|MEDICAL DIAGNOSIS|EDGE)\b/g;
const CAPITALISED = /^[A-Z][a-z\u2019']+$/;

/** Everyday words that some listing also gives as a marker's whole name. */
const EVERYDAY = new Set(
  (
    "appearance bacteria casts colour concentration crystals morphology nodal orange organisms " +
    "protein thyroid turkey vitality volume"
  ).split(" "),
);
const singleWordMarkers = new WeakMap<object, ReadonlySet<string>>();

/**
 * Markers the catalogue lists under one plain word, such as "zonulin", that
 * MARKERS does not hold. namesOnlyListedMarkers looks after the ones it does.
 */
function rarerMarkers(catalogue: readonly NamedTest[]): ReadonlySet<string> {
  const held = singleWordMarkers.get(catalogue);
  if (held) return held;
  const words = new Set<string>();
  for (const { biomarkers_list: list } of catalogue)
    for (const item of Array.isArray(list) ? (list as unknown[]) : []) {
      const word = typeof item === "string" ? normaliseText(item) : "";
      if (
        /^[a-z]{5,}$/.test(word) &&
        !EVERYDAY.has(word) &&
        !MARKER_IDS.some((id) => MARKERS[id].match.test(word))
      )
        words.add(singular(word));
    }
  singleWordMarkers.set(catalogue, words);
  return words;
}

/** The names a text may use for these tests: their own and their markers'. */
export const givenNames = (
  tests: readonly NamedTest[],
  also: readonly MarkerId[] = [],
): string[] => [
  ...tests.map(({ test_name }) => test_name),
  ...[...also, ...tests.flatMap((test) => [...testMarkers(test)])].flatMap(
    (id) => [markerLabel(id), markerLabel(id).replace(/ \(.*$/, "")],
  ),
];

/** True when no provider is named but these tests' own. */
export function namesNoOtherProvider(
  text: string,
  tests: readonly NamedTest[] = [],
): boolean {
  const own = tests
    .map(({ test_name, provider_name }) => `${test_name} ${provider_name}`)
    .join(" ")
    .toLowerCase();
  return [PROVIDER, PROVIDER_CAPITALS].every((pattern) =>
    (text.match(pattern) ?? []).every((name) =>
      own.includes(name.toLowerCase()),
    ),
  );
}

/** The names of tests a text holds, normalised, with no "the" or "this". */
export const testNamesIn = (text: string): string[] =>
  (text.match(TEST_NAME) ?? [])
    .map((name) =>
      normaliseText(name).replace(/^(?:the|this|that|your|our|a|an|each) /, ""),
    )
    // "This Test" on its own is no name.
    .filter((name) => name.includes(" "));

/** "The Advanced Thyroid Blood Test": a run of capitalised words that ends as test names do. */
const TEST_NAME =
  /(?:\b[A-Z][\w'\u2019&+()-]*\s+){1,7}(?:Test|Tests|Check|Checks|Profile|Panel|Screen|Kit|Package)\b/g;
/** An abbreviation such as TSH, HbA1c, IGF-1 or NT-proBNP. */
const ABBREVIATION =
  /(?<![\w-])(?=[\w-]*[A-Z][\w-]*[A-Z0-9])[A-Za-z][\w-]*\w(?![\w-])/g;
const SENTENCE_OPENERS = new Set(
  "it this that each both one another the they these those neither".split(" "),
);
const PLAIN_ABBREVIATIONS = new Set(["uk", "dna", "id"]);

/**
 * True when a text names only what it was given: no test but these, and no
 * abbreviation or proper name that is in none of their names, lists or our own
 * labels for their markers. namesOnlyListedMarkers knows the common markers in
 * full words. This catches a made-up test, another provider and a rarer
 * marker: with the whole catalogue it also knows those in lower case.
 */
export function namesOnlyGivenTests(
  text: string,
  tests: readonly NamedTest[],
  also: readonly MarkerId[] = [],
  catalogue: readonly NamedTest[] = [],
): boolean {
  if (!namesNoOtherProvider(text, tests)) return false;
  const names = tests.map(({ test_name }) => normaliseText(test_name));
  if (
    !testNamesIn(text).every((name) =>
      names.some((given) => given.includes(name)),
    )
  )
    return false;
  const known = new Set(
    normaliseText(
      [
        ...names,
        ...tests.map(({ provider_name }) => provider_name ?? ""),
        ...tests.flatMap(({ biomarkers_list: list }) =>
          Array.isArray(list)
            ? list.filter((item): item is string => typeof item === "string")
            : [],
        ),
        ...[...also, ...tests.flatMap((test) => [...testMarkers(test)])].map(
          markerLabel,
        ),
      ].join(" "),
    )
      .split(" ")
      .flatMap((word) => [word, singular(word)]),
  );
  const rarer = rarerMarkers(catalogue);
  if (
    normaliseText(text)
      .split(" ")
      .map(singular)
      .some((word) => rarer.has(word) && !known.has(word))
  )
    return false;
  // A capital letter inside a sentence is a name: a provider or a product.
  const inside = text
    .split(/[.!?:]\s+/)
    .flatMap((sentence) => sentence.split(/\s+/).slice(1))
    .map((word) => word.replace(/^\W+|\W+$/g, "").replace(/['\u2019]s$/, ""));
  if (
    inside.some(
      (word) => CAPITALISED.test(word) && !known.has(normaliseText(word)),
    )
  )
    return false;
  // "Superhealth sells it": the first word of a sentence, when it sells.
  const sellers = [
    ...text.matchAll(
      /(?:^|[.!?:]\s+)([A-Z][\w'\u2019]+) (?:sells?|offers?|stocks?|makes|has|does|lists?)\b/g,
    ),
  ].map(([, word = ""]) => normaliseText(word));
  if (sellers.some((word) => !SENTENCE_OPENERS.has(word) && !known.has(word)))
    return false;
  return (text.match(ABBREVIATION) ?? []).every((word) =>
    normaliseText(word)
      .split(" ")
      .every(
        (part) =>
          known.has(part) ||
          PLAIN_ABBREVIATIONS.has(part) ||
          PLAIN_ABBREVIATIONS.has(part.replace(/s$/, "")),
      ),
  );
}

/** "under £40" as 40. Null when no limit is stated. */
function readBudget(text: string): number | null {
  const found =
    /\b(?:under|below|less than|no more than|up to|max(?:imum)?(?: of)?)\s*£\s*(\d+(?:\.\d+)?)/i.exec(
      text,
    );
  return found ? Number(found[1]) : null;
}

const singular = (word: string): string => word.replace(/s$/, "");

const CORE_WEIGHT = 2;
const ALSO_WEIGHT = 1;
const NAMED_BONUS = 0.5;
/** For a test sold for one thing the visitor did not mention. */
const OTHER_PURPOSE = 0.3;
/** For a test sold to one sex when the visitor did not say theirs. */
const OTHER_SEX = 0.5;
/** A word in this few test names or fewer says which test is meant. */
const RARE_WORD = 5;
/** Below this a test has too little to do with the request to suggest. */
const MIN_SCORE = 0.3;

const listedPrice = (test: CatalogueTest): number | null =>
  test.total_expected_cost ?? test.price;

/**
 * False for an add-on that needs another test, for a test with no price and
 * for one its provider has sold out. Stock that is not known counts as on sale.
 */
export const canBeBoughtAlone = (test: CatalogueTest): boolean =>
  test.is_addon !== true &&
  test.in_stock !== false &&
  (listedPrice(test) ?? 0) > 0;

/**
 * What a test costs with the sample taken, so that two tests compare fairly.
 * Null when the total leaves out a blood draw with no stated price.
 */
export function costWithSample(test: CatalogueTest): number | null {
  const total = listedPrice(test);
  // The provider sells a blood draw and does not state its fee.
  if (test.collection_fee_type === "varies") return null;
  if (total === null || test.collection_fee_type !== "self_arranged")
    return total;
  const draw = test.collection_fee_amount;
  return draw === null || draw <= 0
    ? null
    : Math.round((total + draw) * 100) / 100;
}

/** How much of a topic a set of markers covers, from 0 to 1. */
function coverage(topic: Topic, has: ReadonlySet<MarkerId>): number {
  const total =
    topic.core.length * CORE_WEIGHT + topic.also.length * ALSO_WEIGHT;
  const got =
    topic.core.filter((id) => has.has(id)).length * CORE_WEIGHT +
    topic.also.filter((id) => has.has(id)).length * ALSO_WEIGHT;
  return got / total;
}

/** The topics the words mention, the first mentioned first. */
function findTopics(words: string, sex: Sex | null): Topic[] {
  const mentioned = TOPICS.filter(
    (topic) =>
      topic.asks.test(words) && (!topic.sex || !sex || topic.sex === sex),
  );
  const replaced = new Set(mentioned.flatMap((topic) => topic.replaces ?? []));
  // "General health check: liver and kidneys" is about the liver and kidneys.
  const specific = mentioned.filter(
    (topic) =>
      topic.id !== "general" &&
      topic.id !== "complete" &&
      !replaced.has(topic.id),
  );
  return (specific.length > 0 ? specific : mentioned)
    .map((topic) => ({ topic, at: words.search(topic.asks) }))
    .sort((a, b) => a.at - b.at)
    .map(({ topic }) => topic);
}

/** The ids of the health topics a text mentions, the first mentioned first. */
export const topicsIn = (text: string, sex: Sex | null = null): string[] =>
  findTopics(normaliseText(text), sex).map(({ id }) => id);

/** How many test names hold each word. */
function wordCounts(tests: readonly CatalogueTest[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const test of tests) {
    const words = normaliseText(test.test_name).split(" ").map(singular);
    for (const word of new Set(words))
      counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return counts;
}

export function matchTests(
  request: MatchRequest,
  tests: readonly CatalogueTest[],
): MatchResult {
  const words = normaliseText(request.text);
  const sex = request.sex ?? impliedSex(words);
  const topics = findTopics(words, sex);
  const asked = MARKER_IDS.filter((id) => MARKERS[id].match.test(words));
  const ownWords = [
    ...new Set(
      words
        .split(" ")
        .filter((word) => word.length > 3 && !PLAIN_WORDS.has(word))
        .map(singular),
    ),
  ];
  const counts = wordCounts(tests);

  const wanted = new Map<MarkerId, number>();
  const want = (id: MarkerId, weight: number) =>
    wanted.set(id, Math.max(wanted.get(id) ?? 0, weight));
  for (const id of asked) want(id, CORE_WEIGHT + 1);
  for (const topic of topics) {
    for (const id of topic.core) want(id, CORE_WEIGHT);
    for (const id of topic.also) want(id, ALSO_WEIGHT);
  }
  const markers = [...wanted.keys()].sort(
    (a, b) => (wanted.get(b) ?? 0) - (wanted.get(a) ?? 0),
  );

  const suits = new Set(
    topics.flatMap((topic) => [
      topic.id,
      ...(topic.replaces ?? []),
      ...(topic.related ?? []),
    ]),
  );
  const purposes = TOPICS.filter(
    (topic) => SOLD_FOR_ONE_THING.has(topic.id) && !suits.has(topic.id),
  );

  const score = (test: CatalogueTest): MatchedTest | null => {
    if (!canBeBoughtAlone(test)) return null;
    const soldTo = testSex(test.test_name);
    if (sex && soldTo && soldTo !== sex) return null;

    const has = testMarkers(test);
    const name = normaliseText(test.test_name);
    let sum = 0;
    let weight = 0;
    let named = false;
    // The topic mentioned first counts double: it is what the visitor chose.
    topics.forEach((topic, index) => {
      const forTopic = topic.names.test(name);
      named ||= forTopic;
      const breadth = topic.breadth
        ? Math.min(test.biomarker_count ?? 0, 80) / 80
        : 0;
      const share = index === 0 ? 2 : 1;
      sum +=
        (coverage(topic, has) + (forTopic ? NAMED_BONUS : 0) + breadth) * share;
      weight += share;
    });
    if (asked.length > 0) {
      const hits = asked.filter((id) => has.has(id)).length;
      const forMarker = asked.some((id) =>
        MARKERS[id].match.test(`${name} test`),
      );
      named ||= forMarker;
      if (hits > 0) sum += hits / asked.length + (forMarker ? NAMED_BONUS : 0);
      weight += 1;
    }
    let total = weight > 0 ? sum / weight : 0;
    if (purposes.some((topic) => topic.names.test(name)))
      total -= OTHER_PURPOSE;

    // Words from the test's own name, such as "lyme" or "mercury".
    const nameWords = new Set(name.split(" ").map(singular));
    const shared = ownWords.filter((word) => nameWords.has(word));
    const rare = shared.filter((word) => (counts.get(word) ?? 0) <= RARE_WORD);
    if (rare.length > 0) named = true;
    total += Math.min(
      0.75,
      (rare.length > 0 ? 0.2 : 0) +
        rare.length * 0.3 +
        (shared.length - rare.length) * 0.05,
    );
    if (!sex && soldTo) total -= OTHER_SEX;
    if (total < MIN_SCORE) return null;
    return {
      test,
      score: Math.round(total * 100) / 100,
      cost: costWithSample(test),
      covered: markers.filter((id) => has.has(id)),
      named,
    };
  };

  let ranked = tests
    .flatMap((test) => {
      const matched = score(test);
      return matched ? [matched] : [];
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        (a.cost ?? Infinity) - (b.cost ?? Infinity) ||
        (a.test.id < b.test.id ? -1 : 1),
    );

  if (ranked.length === 0 && topics.length === 0) {
    const general = GENERAL.label;
    return request.text === general
      ? { topics: [], markers: [], ranked: [], understood: false }
      : {
          ...matchTests({ ...request, text: general }, tests),
          topics: [],
          understood: false,
        };
  }

  // A stated preference or limit applies when at least one match meets it.
  const keep = (meets: (match: MatchedTest) => boolean) => {
    const kept = ranked.filter(meets);
    if (kept.length > 0) ranked = kept;
  };
  if (request.method === "home")
    keep(({ test }) => test.home_kit_available === true);
  if (request.method === "clinic")
    keep(({ test }) => test.clinic_visit_available === true);
  const budget = readBudget(request.text);
  if (budget !== null) keep(({ cost }) => cost !== null && cost <= budget);

  return {
    topics: topics.map((topic) => topic.label),
    markers,
    ranked,
    understood: true,
  };
}

/** The first matches with at most one from each provider. */
export function onePerProvider(
  ranked: readonly MatchedTest[],
  limit: number,
): MatchedTest[] {
  const providers = new Set<string>();
  return ranked
    .filter(({ test }) => {
      if (providers.has(test.provider_id)) return false;
      providers.add(test.provider_id);
      return true;
    })
    .slice(0, limit);
}
