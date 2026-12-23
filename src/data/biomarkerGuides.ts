/**
 * Biomarker & test explainer guides.
 * Each entry powers a /guides/:slug page targeting a specific high-intent
 * UK search term identified in the Semrush gap analysis vs Medichecks and other UK providers.
 *
 * Editorial rules (per project knowledge):
 *  - British English
 *  - No diagnostic claims, no outcome guarantees
 *  - Plain-English explanations of clinical terms on first use
 *  - Non-guaranteed turnaround phrasing
 */

export type BiomarkerGuide = {
  slug: string;
  /** Primary keyword the page targets. Used in H1 verbatim. */
  keyword: string;
  /** SEO <title> (≤60 chars, brand suffix appended by Helmet). */
  title: string;
  /** Meta description (50-160 chars). */
  description: string;
  /** One-line strapline shown under H1. */
  strapline: string;
  /** Opening paragraph — answers the search intent in the first 2 sentences. */
  intro: string;
  /** Key biomarkers measured / related markers. */
  biomarkers: { name: string; what: string }[];
  /** "Why it matters" bullets. */
  whyItMatters: string[];
  /** "How testing works" steps. */
  howItWorks: string[];
  /** FAQ pairs — also emitted as FAQPage JSON-LD. */
  faqs: { q: string; a: string }[];
  /** Comparison hub the CTA links to. */
  compareHref: string;
  /** Category for the index hub grouping. */
  category:
    | "Hormones"
    | "Vitamins & Minerals"
    | "Organ Health"
    | "Inflammation & Immunity"
    | "General";
};

export const biomarkerGuides: BiomarkerGuide[] = [
  {
    slug: "testosterone-test",
    keyword: "Testosterone Test",
    title: "Testosterone blood test UK explained",
    description:
      "What total testosterone, free testosterone and SHBG show, why you take a morning sample, and finger-prick kits versus a clinic blood draw.",
    strapline:
      "Total and free testosterone, SHBG, and what the numbers typically mean.",
    intro:
      "A testosterone test measures the level of testosterone in your blood. Private testosterone tests in the UK typically measure total testosterone, free testosterone and SHBG (sex hormone binding globulin) so you can see both the total amount and how much is biologically available.",
    biomarkers: [
      {
        name: "Total testosterone",
        what: "The combined amount of testosterone in your blood, both bound and free.",
      },
      {
        name: "Free testosterone",
        what: "The fraction not bound to proteins — the portion considered biologically active.",
      },
      {
        name: "SHBG",
        what: "A protein that binds testosterone. High SHBG can reduce the free testosterone available to your body.",
      },
      {
        name: "Albumin",
        what: "Used alongside SHBG to calculate free testosterone accurately.",
      },
    ],
    whyItMatters: [
      "Low testosterone is associated with low energy, reduced libido, mood changes and loss of muscle mass.",
      "Levels follow a daily rhythm — most clinical labs recommend a morning sample (typically before 11am).",
      "Results should always be interpreted by a qualified clinician alongside your symptoms.",
    ],
    howItWorks: [
      "Choose a finger-prick home kit or a clinic venous draw from an accredited provider.",
      "Collect the sample in the morning and post it or return it to the lab. You don't usually need to fast for testosterone alone. If the panel also measures glucose or cholesterol, follow the provider's fasting instructions.",
      "Results are typically returned in 2–5 working days with a clinician-reviewed report.",
    ],
    faqs: [
      {
        q: "What is a normal testosterone level for a man?",
        a: "UK reference ranges for adult men typically sit around 8.6–29 nmol/L for total testosterone, but ranges vary by laboratory and age. Always interpret results against the range printed on your report and discuss with a clinician.",
      },
      // The next four questions came from /blog/total-vs-free-testosterone,
      // merged into this guide on 23/12/2026. That address now redirects here.
      {
        q: "What is the difference between total and free testosterone?",
        a: "Total testosterone counts all the testosterone in your blood. Most of it is bound to two proteins, SHBG and albumin, and cannot act on your tissues while bound. Free testosterone is the small unbound share, usually 1 to 3% of the total, that your body can use. Two people with the same total can have different free levels because their SHBG differs.",
      },
      {
        q: "Should I test total or free testosterone?",
        a: "Start with a panel that measures total testosterone, SHBG and albumin. The laboratory can then calculate free testosterone from the same sample. UK clinical pathways use this calculated value, because direct free testosterone tests, known as immunoassays, are less reliable.",
      },
      {
        q: "Can free testosterone be low when total testosterone is normal?",
        a: "Yes. High SHBG binds more testosterone and lowers the free share. SHBG rises with age, an overactive thyroid, liver disease and oestrogen exposure. A clinician may check calculated free testosterone when your symptoms and your total reading don't match. For adult men, most UK laboratories report a calculated free testosterone range of about 200 to 620 pmol/L, but use the range printed on your own report.",
      },
      {
        q: "Do I need a second test if my result is low?",
        a: "UK guidance from the British Society for Sexual Medicine (2022) recommends repeating a low or borderline result on a second early-morning sample, taken before 11am, before any clinical decision. One low reading is not a diagnosis.",
      },
      {
        q: "Do I need a doctor's referral?",
        a: "No. Private testosterone tests in the UK are available direct-to-consumer from CQC-regulated providers, with clinician-reviewed reports included.",
      },
      {
        q: "Finger-prick or venous blood draw?",
        a: "Both are accepted by UKAS-accredited laboratories. Venous samples are generally preferred when accuracy is critical or when multiple hormones are tested together.",
      },
    ],
    compareHref: "/tests/hormones",
    category: "Hormones",
  },
  {
    slug: "low-testosterone-symptoms",
    keyword: "Low Testosterone Symptoms",
    title: "Low testosterone symptoms and testing",
    description:
      "Common signs of low testosterone in men, the hormones a male panel checks, and why clinicians advise a repeat test before any diagnosis.",
    strapline:
      "What low testosterone can feel like — and when a test is worth considering.",
    intro:
      "Low testosterone (sometimes called low T or male hypogonadism) can cause a cluster of symptoms that build up gradually. Recognising the pattern is the first step; a blood test from an accredited UK lab is how clinicians confirm whether levels are actually low.",
    biomarkers: [
      {
        name: "Total testosterone",
        what: "The headline measurement clinicians use to confirm low T.",
      },
      {
        name: "Free testosterone",
        what: "The active fraction — sometimes low even when total testosterone looks normal.",
      },
      {
        name: "LH & FSH",
        what: "Pituitary hormones that help identify whether the cause is testicular or pituitary.",
      },
      {
        name: "Prolactin & oestradiol",
        what: "Often included in advanced male hormone panels to give a fuller picture.",
      },
    ],
    whyItMatters: [
      "Symptoms overlap with many other conditions (thyroid issues, low iron, depression) — testing helps narrow it down.",
      "Self-diagnosis from symptoms alone is unreliable; lab confirmation is essential before any treatment is considered.",
      "Lifestyle factors (sleep, training load, weight) can influence testosterone meaningfully.",
    ],
    howItWorks: [
      "Make a symptom list — energy, libido, mood, recovery, body composition.",
      "Order a comprehensive male hormone panel and collect a morning sample.",
      "Review the clinician-written report; repeat testing is usually advised before any diagnosis is made.",
    ],
    faqs: [
      {
        q: "What are the most common symptoms of low testosterone?",
        a: "Low libido, persistent fatigue, low mood, reduced morning erections, loss of muscle mass, increased body fat and poor recovery from exercise are the most frequently reported symptoms.",
      },
      {
        q: "At what age does testosterone start to decline?",
        a: "Testosterone typically declines gradually from around age 30, by roughly 1% per year on average, but trajectories vary widely between individuals.",
      },
      {
        q: "Can lifestyle changes improve testosterone?",
        a: "Sleep, resistance training, maintaining a healthy weight and managing stress are all associated with healthier testosterone levels. A test gives you a baseline to track against.",
      },
    ],
    compareHref: "/tests/mens-health",
    category: "Hormones",
  },
  {
    slug: "cortisol-test",
    keyword: "Cortisol Test",
    title: "Cortisol test UK: blood and saliva",
    description:
      "How blood and saliva cortisol tests differ, why sample timing matters, what ACTH adds, and what a normal morning level looks like.",
    strapline:
      "Your body's primary stress hormone — and how it's typically measured.",
    intro:
      "A cortisol test measures the level of cortisol — your body's primary stress hormone — in blood, saliva or urine. Private cortisol tests in the UK are available from CQC-regulated providers, with most clinical labs preferring a morning blood sample taken between 8 and 10am.",
    biomarkers: [
      {
        name: "Serum cortisol",
        what: "Total cortisol in the blood — the standard clinical measurement.",
      },
      {
        name: "Salivary cortisol",
        what: "Useful for assessing the diurnal rhythm across the day.",
      },
      {
        name: "ACTH",
        what: "Pituitary hormone that drives cortisol release; sometimes tested alongside cortisol.",
      },
    ],
    whyItMatters: [
      "Cortisol follows a daily curve — highest in the morning, lowest around midnight.",
      "Persistently high or low levels can point to adrenal or pituitary conditions that need medical assessment.",
      "Single readings have limited value without timing context; clinician interpretation is essential.",
    ],
    howItWorks: [
      "Order a morning cortisol blood test or a multi-sample salivary kit.",
      "Collect according to instructions — timing matters more than for most tests.",
      "Results are typically returned in 2–4 working days with reference ranges.",
    ],
    faqs: [
      {
        q: "What is a normal morning cortisol level?",
        a: "UK labs typically use a morning serum cortisol reference range of around 133–537 nmol/L, but this varies by lab and assay. Always read the range printed on your own report.",
      },
      {
        q: "Should I test blood or saliva?",
        a: "Blood is the standard for screening single-time-point cortisol. Salivary tests across the day are better for assessing rhythm and are often used in functional medicine.",
      },
      {
        q: "Can high cortisol cause weight gain?",
        a: "Sustained high cortisol is associated with central weight gain, but many other factors are involved. A test is a starting point, not a diagnosis.",
      },
    ],
    compareHref: "/tests/hormones",
    category: "Hormones",
  },
  {
    slug: "ferritin-test",
    keyword: "Ferritin & Iron Test",
    title: "Ferritin and iron blood test explained",
    description:
      "What ferritin, serum iron, transferrin and TIBC tell you about iron stores, how to prepare for the test, and what counts as low ferritin.",
    strapline: "Ferritin is the best single marker of your body's iron stores.",
    intro:
      "Ferritin is a protein that stores iron in your body — measuring it is the most reliable single test for iron deficiency. A full iron profile also measures serum iron, transferrin and transferrin saturation to distinguish low stores from other causes of low iron.",
    biomarkers: [
      {
        name: "Ferritin",
        what: "The main store of iron in your body — low ferritin is the earliest sign of iron deficiency.",
      },
      {
        name: "Serum iron",
        what: "The amount of iron currently circulating in your blood.",
      },
      {
        name: "Transferrin",
        what: "The protein that carries iron around the body.",
      },
      {
        name: "Transferrin saturation",
        what: "How much of your transferrin is actually carrying iron.",
      },
      {
        name: "TIBC",
        what: "Total iron-binding capacity — your blood's ability to bind iron.",
      },
    ],
    whyItMatters: [
      "Iron deficiency is one of the most common nutritional deficiencies, particularly in women of reproductive age.",
      "Ferritin can be falsely raised by inflammation, so a full iron profile is often more informative.",
      "Symptoms of low iron include fatigue, breathlessness, pale skin and brittle nails.",
    ],
    howItWorks: [
      "Order a finger-prick or venous iron profile from a UKAS-accredited lab.",
      "Avoid iron supplements for 24 hours before testing for the most accurate reading.",
      "Results are typically returned in 2–4 working days with a clinician-reviewed report.",
    ],
    faqs: [
      {
        q: "What ferritin level is considered low?",
        a: "UK guidance typically considers ferritin below 30 µg/L as suggestive of iron deficiency, though some clinicians use a 50 µg/L threshold for symptomatic individuals. Always interpret against your lab's reference range.",
      },
      {
        q: "Do I need to fast before an iron test?",
        a: "Fasting is not strictly required for ferritin, but morning samples taken before food and supplements are preferred for consistency.",
      },
    ],
    compareHref: "/tests/vitamins",
    category: "Vitamins & Minerals",
  },
  {
    slug: "vitamin-d-test",
    keyword: "Vitamin D Blood Test",
    title: "Vitamin D blood test UK explained",
    description:
      "What a 25-OH vitamin D test measures, what counts as a healthy level, how often to test, and how home finger-prick kits work.",
    strapline:
      "25-OH vitamin D is the standard measurement of your vitamin D status.",
    intro:
      "A vitamin D blood test measures 25-hydroxyvitamin D — known as 25-OH D — which is the form clinicians use to assess vitamin D status. In the UK, deficiency is common between October and March when sunlight exposure is limited.",
    biomarkers: [
      {
        name: "25-OH Vitamin D",
        what: "The storage form of vitamin D and the standard clinical measurement.",
      },
    ],
    whyItMatters: [
      "Vitamin D supports bone health, immune function and muscle function.",
      "Public Health England advises considering a 10 µg daily supplement during autumn and winter for most UK adults.",
      "Both deficiency and excess are possible — testing avoids guessing your dose.",
    ],
    howItWorks: [
      "Order a finger-prick home kit or a clinic venous draw from an accredited UK provider.",
      "Collect the sample and return by post; most kits include pre-paid return packaging.",
      "Results are typically returned in 2–5 working days.",
    ],
    faqs: [
      {
        q: "What is a healthy vitamin D level?",
        a: "UK NICE guidance defines deficiency as below 25 nmol/L, insufficiency as 25–50 nmol/L and sufficiency as 50 nmol/L or above. Many clinicians target 75–100 nmol/L for optimal health.",
      },
      {
        q: "How often should I test vitamin D?",
        a: "Once or twice a year is usually enough for most adults — typically late winter (to catch deficiency) and late summer (to confirm replenishment).",
      },
    ],
    compareHref: "/tests/vitamins",
    category: "Vitamins & Minerals",
  },
  {
    slug: "thyroid-test",
    keyword: "Thyroid Test",
    title: "Thyroid blood test: TSH, FT4 and FT3",
    description:
      "What TSH, FT4, FT3 and TPO antibodies each tell you, what a high TSH means, and whether to choose TSH alone or a full thyroid panel.",
    strapline:
      "TSH, FT4, FT3 and thyroid antibodies — what each marker actually tells you.",
    intro:
      "A thyroid test measures the hormones that regulate your metabolism. A basic thyroid screen looks at TSH (thyroid stimulating hormone), while an advanced panel adds FT4, FT3 and thyroid antibodies to give a complete picture of how your thyroid is functioning.",
    biomarkers: [
      {
        name: "TSH",
        what: "Made by the pituitary — the most sensitive single screen for thyroid problems.",
      },
      {
        name: "Free T4 (FT4)",
        what: "The main hormone produced by the thyroid gland.",
      },
      {
        name: "Free T3 (FT3)",
        what: "The active hormone that drives metabolism in your cells.",
      },
      {
        name: "TPO antibodies",
        what: "Raised in autoimmune thyroid conditions such as Hashimoto's.",
      },
    ],
    whyItMatters: [
      "Thyroid issues are common and often missed — symptoms overlap with stress, low iron and menopause.",
      "An advanced panel is more informative than a TSH-only test when symptoms are present.",
      "Thyroid results should always be interpreted by a clinician alongside symptoms.",
    ],
    howItWorks: [
      "Order a thyroid panel as a finger-prick home kit or clinic blood draw.",
      "Sample in the morning, ideally before any biotin-containing supplements.",
      "Results are typically returned in 2–5 working days with reference ranges and clinician comments.",
    ],
    faqs: [
      {
        q: "What does a high TSH mean?",
        a: "A raised TSH usually suggests an underactive thyroid (hypothyroidism), as the pituitary increases TSH to try to stimulate more hormone production. A clinician will normally repeat the test and check FT4 before any diagnosis.",
      },
      {
        q: "TSH-only or full panel?",
        a: "TSH alone is fine for routine screening when you have no symptoms. If you have symptoms (fatigue, weight changes, hair loss, mood changes), a full panel including FT4, FT3 and antibodies is usually more informative.",
      },
    ],
    compareHref: "/tests/thyroid",
    category: "Hormones",
  },
  {
    slug: "liver-function-test",
    keyword: "Liver Function Test",
    title: "Liver function test: ALT, AST and GGT",
    description:
      "What ALT, AST, ALP, GGT, bilirubin and albumin measure, what a high ALT can mean, and whether you need to fast before a liver test.",
    strapline: "What ALT, AST, ALP, GGT and bilirubin actually measure.",
    intro:
      "A liver function test (LFT) is a blood test that checks how well your liver is working. It measures a panel of enzymes and proteins — ALT, AST, ALP, GGT, bilirubin and albumin — that can flag liver stress, damage or disease.",
    biomarkers: [
      {
        name: "ALT",
        what: "An enzyme released when liver cells are damaged — often the first marker to rise.",
      },
      { name: "AST", what: "Another liver enzyme; useful read alongside ALT." },
      {
        name: "ALP",
        what: "Raised in bile duct issues and some bone conditions.",
      },
      {
        name: "GGT",
        what: "Sensitive to alcohol intake and bile duct problems.",
      },
      {
        name: "Bilirubin",
        what: "A breakdown product of red blood cells; high levels can cause jaundice.",
      },
      {
        name: "Albumin",
        what: "The main protein made by the liver; low levels suggest chronic liver impairment.",
      },
    ],
    whyItMatters: [
      "Many liver conditions are silent in their early stages — testing can catch issues before symptoms appear.",
      "Alcohol intake, certain medications and intense exercise can all temporarily affect LFT results.",
      "Results should always be interpreted alongside lifestyle and clinical history.",
    ],
    howItWorks: [
      "Order a liver function panel as a finger-prick home kit or clinic venous draw.",
      "Avoid alcohol for 24–48 hours before testing for the most representative reading.",
      "Results are typically returned in 2–4 working days with reference ranges.",
    ],
    faqs: [
      {
        q: "What does a high ALT mean?",
        a: "Raised ALT usually indicates that liver cells are under stress. Common causes include fatty liver, alcohol, certain medications, viral hepatitis or recent strenuous exercise. A clinician will normally repeat the test and look at the full panel before any conclusion.",
      },
      {
        q: "Do I need to fast?",
        a: "Most LFT panels do not require fasting, but if cholesterol or glucose is included on the same panel, a 10–12 hour fast is usually recommended.",
      },
    ],
    compareHref: "/compare?category=liver",
    category: "Organ Health",
  },
  {
    slug: "kidney-function-test",
    keyword: "Kidney Function Test",
    title: "Kidney function test UK explained",
    description:
      "What creatinine, eGFR, urea and electrolytes measure, what a normal eGFR looks like, and how hydration affects kidney results.",
    strapline:
      "Creatinine, eGFR, urea and electrolytes — the standard kidney markers.",
    intro:
      "A kidney function test measures how well your kidneys are filtering waste. The standard panel includes creatinine, eGFR (estimated glomerular filtration rate), urea and electrolytes such as sodium and potassium.",
    biomarkers: [
      {
        name: "Creatinine",
        what: "A waste product cleared by the kidneys — the headline marker of kidney function.",
      },
      {
        name: "eGFR",
        what: "A calculation that estimates how well your kidneys are filtering blood.",
      },
      {
        name: "Urea",
        what: "Another waste product; affected by protein intake, hydration and kidney function.",
      },
      {
        name: "Sodium & potassium",
        what: "Electrolytes regulated by the kidneys.",
      },
    ],
    whyItMatters: [
      "Chronic kidney disease is often silent until later stages — early detection is valuable.",
      "Hydration, diet and certain medications can affect kidney markers.",
      "Anyone with diabetes, high blood pressure or a family history should consider periodic testing.",
    ],
    howItWorks: [
      "Order a kidney function panel as a finger-prick home kit or clinic blood draw.",
      "Stay normally hydrated in the 24 hours before testing — avoid heavy protein loads or supplements.",
      "Results are typically returned in 2–4 working days.",
    ],
    faqs: [
      {
        q: "What is a normal eGFR?",
        a: "An eGFR of 90 mL/min/1.73m² or above is generally considered normal for adults. Values between 60–89 may be normal depending on age; below 60 for 3 months or more meets the definition of chronic kidney disease.",
      },
      {
        q: "Can dehydration affect kidney results?",
        a: "Yes — mild dehydration can raise creatinine and urea temporarily. Test when normally hydrated for the most representative result.",
      },
    ],
    compareHref: "/compare?category=kidney",
    category: "Organ Health",
  },
  {
    slug: "crp-test",
    keyword: "CRP Test (Inflammation)",
    title: "CRP blood test for inflammation",
    description:
      "What CRP and hs-CRP measure, what a normal level is, what raises CRP, and why you should wait after an illness before testing.",
    strapline:
      "C-reactive protein — the most common marker of inflammation in the blood.",
    intro:
      "A CRP test measures C-reactive protein in your blood, a marker that rises with inflammation. A high-sensitivity CRP (hs-CRP) test can also be used as part of cardiovascular risk assessment.",
    biomarkers: [
      {
        name: "CRP",
        what: "Standard C-reactive protein — rises with infection, injury or chronic inflammation.",
      },
      {
        name: "hs-CRP",
        what: "High-sensitivity CRP — used to detect low-grade inflammation linked to cardiovascular risk.",
      },
    ],
    whyItMatters: [
      "Chronic low-grade inflammation is linked to cardiovascular disease and metabolic conditions.",
      "Acute infections or injuries can raise CRP dramatically — clinicians usually retest once recovered.",
      "Results are most useful alongside other markers such as cholesterol and HbA1c.",
    ],
    howItWorks: [
      "Order CRP or hs-CRP as a standalone test or as part of a wellness panel.",
      "Avoid testing within 1–2 weeks of an acute illness or injury for a true baseline.",
      "Results are typically returned in 2–4 working days.",
    ],
    faqs: [
      {
        q: "What is a normal CRP level?",
        a: "Standard CRP is usually under 5 mg/L in healthy adults. For hs-CRP, a level under 1 mg/L is considered low cardiovascular risk, 1–3 mg/L moderate risk and above 3 mg/L higher risk.",
      },
      {
        q: "What raises CRP?",
        a: "Infection, injury, autoimmune conditions, obesity and smoking can all raise CRP. Even an intense workout can transiently elevate it.",
      },
    ],
    compareHref: "/tests/heart",
    category: "Inflammation & Immunity",
  },
  {
    slug: "autoimmune-blood-test",
    keyword: "Autoimmune Blood Test",
    title: "Autoimmune blood test UK explained",
    description:
      "The antibodies UK autoimmune panels check, including ANA, rheumatoid factor and TPO, and why one positive result cannot diagnose a condition.",
    strapline:
      "How autoimmune conditions are typically screened in private UK testing.",
    intro:
      "Autoimmune blood tests look for antibodies your immune system has produced against your own tissues. Common screening tests include ANA (antinuclear antibodies), rheumatoid factor, anti-CCP, TPO antibodies and coeliac screening.",
    biomarkers: [
      {
        name: "ANA",
        what: "A general screen for autoimmune disease, often raised in lupus and related conditions.",
      },
      {
        name: "Rheumatoid factor",
        what: "Used to help assess rheumatoid arthritis.",
      },
      {
        name: "Anti-CCP",
        what: "A more specific marker for rheumatoid arthritis than rheumatoid factor alone.",
      },
      {
        name: "TPO antibodies",
        what: "Raised in autoimmune thyroid disease such as Hashimoto's.",
      },
      { name: "tTG IgA", what: "First-line screen for coeliac disease." },
    ],
    whyItMatters: [
      "Autoimmune conditions are common and frequently underdiagnosed, particularly in women.",
      "Antibody tests are screening tools — diagnosis always requires clinical assessment.",
      "Some antibodies can be positive in healthy people, so context matters.",
    ],
    howItWorks: [
      "Order a targeted autoimmune panel based on your symptoms (joints, thyroid, gut, skin).",
      "Most panels require a venous blood draw at a clinic rather than a finger-prick.",
      "Results are typically returned in 3–7 working days with clinician comments.",
    ],
    faqs: [
      {
        q: "Can a single test diagnose an autoimmune condition?",
        a: "No. Antibody tests support diagnosis but are never used in isolation. A clinician will combine symptoms, examination and additional investigations before any diagnosis is made.",
      },
      {
        q: "Can I have a positive ANA but be healthy?",
        a: "Yes — a low-titre positive ANA is found in a small proportion of healthy adults. The result needs interpretation in clinical context.",
      },
    ],
    compareHref: "/test/general-health",
    category: "Inflammation & Immunity",
  },
  {
    slug: "finger-prick-blood-test",
    keyword: "Finger-Prick Blood Test",
    title: "Finger-prick blood test: how it works",
    description:
      "Which markers work on a finger-prick sample, how to collect one at home, and how its accuracy compares with a venous blood draw.",
    strapline:
      "Convenient home testing — what works on a finger-prick sample and what doesn't.",
    intro:
      "A finger-prick blood test lets you collect a small blood sample at home, then post it to an accredited UK lab. Most common biomarkers — thyroid, vitamins, hormones, cholesterol and HbA1c — can be measured reliably from a finger-prick sample.",
    biomarkers: [
      {
        name: "Thyroid (TSH, FT4, FT3)",
        what: "Routinely tested via finger-prick by UKAS-accredited labs.",
      },
      {
        name: "Vitamins (D, B12, folate)",
        what: "All commonly tested from a small finger-prick sample.",
      },
      {
        name: "Hormones",
        what: "Testosterone, oestradiol, progesterone and others available via home kit.",
      },
      {
        name: "HbA1c & cholesterol",
        what: "Used to monitor diabetes risk and cardiovascular health.",
      },
    ],
    whyItMatters: [
      "Home finger-prick kits remove the need to visit a clinic for many tests.",
      "Some tests — including most autoimmune panels and full hormone profiles — still require a venous sample.",
      "Following the collection instructions carefully avoids haemolysis (damaged sample) and a wasted kit.",
    ],
    howItWorks: [
      "Order a kit online — it arrives by post within 1–3 working days.",
      "Warm your hands, prick the side of a finger using the supplied lancet, and fill the small tube.",
      "Post the sample using the included pre-paid envelope. Results are typically returned in 2–5 working days.",
    ],
    faqs: [
      {
        q: "Are finger-prick tests as accurate as venous tests?",
        a: "For most common biomarkers, yes — UKAS-accredited labs validate finger-prick samples against venous standards. A small number of tests are still preferred from a venous draw.",
      },
      {
        q: "What if I can't get enough blood?",
        a: "Most providers will send a replacement kit free of charge if the lab can't process your sample due to insufficient volume or haemolysis.",
      },
    ],
    compareHref: "/at-home-tests",
    category: "General",
  },
  {
    slug: "female-hormone-test",
    keyword: "Female Hormone Test",
    title: "Female hormone blood test explained",
    description:
      "What oestradiol, progesterone, LH, FSH, AMH and prolactin measure, which cycle day to test on, and what a blood test shows about perimenopause.",
    strapline:
      "Oestradiol, progesterone, LH, FSH, AMH and prolactin — what each measures.",
    intro:
      "A female hormone test measures the hormones that regulate your menstrual cycle, fertility and perimenopause. The right panel and timing depend on what you're trying to understand — cycle health, fertility, perimenopause or PCOS.",
    biomarkers: [
      {
        name: "Oestradiol",
        what: "The main form of oestrogen — changes across the cycle and falls in menopause.",
      },
      {
        name: "Progesterone",
        what: "Rises after ovulation; tested mid-luteal phase to confirm ovulation.",
      },
      {
        name: "LH & FSH",
        what: "Pituitary hormones that drive the cycle. Raised FSH is a marker of perimenopause.",
      },
      {
        name: "AMH",
        what: "A marker of ovarian reserve, commonly used in fertility assessment.",
      },
      {
        name: "Prolactin",
        what: "Raised levels can disrupt the cycle and affect fertility.",
      },
    ],
    whyItMatters: [
      "Cycle timing matters — most hormone tests are best collected on specific days of your cycle.",
      "A single result rarely tells the full story; clinicians often look at multiple hormones together.",
      "Symptoms (cycle changes, mood, sleep, hot flushes) are essential context alongside lab values.",
    ],
    howItWorks: [
      "Pick the panel that matches your goal — cycle health, fertility or perimenopause.",
      "Collect at the recommended cycle day (often day 3 for LH/FSH, day 21 for progesterone).",
      "Results are typically returned in 2–5 working days with clinician interpretation.",
    ],
    faqs: [
      {
        q: "When in my cycle should I test hormones?",
        a: "LH, FSH and oestradiol are usually tested on days 2–5 of your cycle. Progesterone is tested 7 days after ovulation (typically around day 21 of a 28-day cycle). AMH can be tested at any time.",
      },
      {
        q: "Can a blood test diagnose perimenopause?",
        a: "Hormone tests can support the picture but are not used in isolation. Perimenopause is primarily diagnosed clinically from symptoms in women aged 45 or over.",
      },
    ],
    compareHref: "/tests/womens-health",
    category: "Hormones",
  },
  {
    slug: "globulins",
    keyword: "Globulin Blood Test",
    title: "Globulin blood test: what it measures",
    description:
      "What alpha, beta and gamma globulins measure, what high or low levels can mean, and which private blood tests include globulin.",
    strapline:
      "Alpha, beta and gamma globulins — what they measure and what the numbers typically suggest.",
    intro:
      "Globulins are a group of proteins made by your liver and immune system that circulate in your blood alongside albumin. On a UK private blood test, globulin is usually reported as total globulin (calculated from total protein minus albumin) and as an albumin/globulin (A/G) ratio, with specialist panels also breaking it down into alpha-1, alpha-2, beta and gamma fractions through serum protein electrophoresis.",
    biomarkers: [
      {
        name: "Total globulin",
        what: "The combined level of all non-albumin proteins in serum. Calculated as total protein minus albumin.",
      },
      {
        name: "Albumin/globulin (A/G) ratio",
        what: "The balance between albumin and globulin. A shift up or down can point to liver, kidney or immune system changes.",
      },
      {
        name: "Alpha-1 & alpha-2 globulins",
        what: "Acute-phase proteins that rise with inflammation, infection or tissue injury.",
      },
      {
        name: "Beta globulins",
        what: "Includes transferrin (iron transport) and complement proteins involved in immune response.",
      },
      {
        name: "Gamma globulins (immunoglobulins)",
        what: "Antibodies produced by the immune system — IgG, IgA, IgM. Reported individually on immunoglobulin panels.",
      },
    ],
    whyItMatters: [
      "Low globulin can suggest reduced protein production by the liver or protein loss through the kidneys or gut.",
      "High globulin is often linked to chronic inflammation, infection or immune-related conditions — a doctor will usually request protein electrophoresis to look closer.",
      "The A/G ratio adds context that either marker misses on its own — it is one reason globulin is reported on most liver function and general health panels.",
      "Results should always be interpreted by a qualified clinician alongside your symptoms, medications and other markers.",
    ],
    howItWorks: [
      "Order a general health, liver function or comprehensive wellness panel from a CQC-regulated provider — most include total protein, albumin and globulin as standard.",
      "Provide a venous blood sample at a clinic or via a home phlebotomy visit. Finger-prick kits can measure total protein and albumin but are less commonly used for detailed protein studies.",
      "UKAS-accredited labs typically return results in 2–5 working days with a clinician-reviewed report showing your levels against the laboratory reference range.",
    ],
    faqs: [
      {
        q: "What are globulins in a blood test?",
        a: "Globulins are a family of blood proteins made by the liver and immune system. They include transport proteins, acute-phase proteins and antibodies (immunoglobulins). On a standard UK blood test, globulin is reported as a single total figure derived from total protein minus albumin.",
      },
      {
        q: "What is a normal globulin level?",
        a: "UK laboratories typically use a reference range of around 20–35 g/L for total globulin in adults, with an A/G ratio of roughly 1.0–2.5. Ranges vary by laboratory, age and sex — always read your result against the range printed on your report.",
      },
      {
        q: "What causes high globulin levels?",
        a: "Persistently raised globulin is most often linked to chronic inflammation, chronic infection or immune-related conditions. A clinician will usually arrange serum protein electrophoresis to see which fraction is elevated before drawing conclusions.",
      },
      {
        q: "What causes low globulin levels?",
        a: "Low globulin can point to reduced production by the liver, protein loss through the kidneys or digestive tract, or immune deficiency. It is uncommon in isolation and is always interpreted alongside albumin, liver enzymes and clinical history.",
      },
      {
        q: "Which private blood tests include globulin?",
        a: "Globulin is included in most UK liver function tests, general health MOTs and comprehensive wellness panels from providers such as Medichecks, Randox Health and London Medical Laboratory. Compare prices and biomarkers on our comparison hub before booking.",
      },
    ],
    compareHref: "/compare?category=liver",
    category: "Organ Health",
  },
];

export const guidesBySlug = (slug: string) =>
  biomarkerGuides.find((g) => g.slug === slug);

export const guideCategories = Array.from(
  new Set(biomarkerGuides.map((g) => g.category)),
);
