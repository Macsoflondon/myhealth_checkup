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
        what: "The fraction not bound to proteins, which is considered biologically active.",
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
      "Levels follow a daily rhythm. The British Society for Sexual Medicine advises a sample between 7am and 11am.",
      "Results should always be interpreted by a qualified clinician alongside your symptoms.",
    ],
    howItWorks: [
      "Choose a finger-prick home kit or a clinic venous draw from a UK provider.",
      "Collect the sample in the morning and post it or return it to the lab. You don't usually need to fast for testosterone alone. If the panel also measures glucose or cholesterol, follow the provider's fasting instructions.",
      "Each test lists its own result time. A test's page says so where the provider includes a clinician's review.",
    ],
    faqs: [
      {
        q: "What is a normal testosterone level for a man?",
        a: "Laboratories set their own ranges, so use the one printed on your report. The British Society for Sexual Medicine treats a total testosterone below 12 nmol/L as low or borderline, and asks for a second test. Discuss your result with a clinician.",
      },
      // The next four questions came from /blog/total-vs-free-testosterone,
      // merged into this guide on 23/12/2026. That address now redirects here.
      {
        q: "What is the difference between total and free testosterone?",
        a: "Total testosterone counts all the testosterone in your blood. Most of it is bound to two proteins, SHBG and albumin, and cannot act on your tissues while bound. Free testosterone is the small unbound share, usually 1 to 3% of the total, that your body can use. Two people with the same total can have different free levels because their SHBG differs.",
      },
      {
        q: "Should I test total or free testosterone?",
        a: "Start with a panel that measures total testosterone, SHBG and albumin. The laboratory can then calculate free testosterone from the same sample. The British Society for Sexual Medicine asks doctors to use this calculated value when total testosterone is borderline.",
      },
      {
        q: "Can free testosterone be low when total testosterone is normal?",
        a: "Yes. High SHBG binds more testosterone and lowers the free share. SHBG rises in older men, and with an overactive thyroid, liver disease and oestrogen use. A clinician may check calculated free testosterone when your symptoms and your total reading don't match. Use the range printed on your own report.",
      },
      {
        q: "Do I need a second test if my result is low?",
        a: "Yes. The British Society for Sexual Medicine advises at least two tests, about four weeks apart, each from a sample taken between 7am and 11am. One low reading is not a diagnosis.",
      },
      {
        q: "Do I need a doctor's referral?",
        a: "No. Private testosterone tests in the UK are available direct-to-consumer from UK providers. A test's page says so where the provider includes a clinician's review.",
      },
      {
        q: "Finger-prick or venous blood draw?",
        a: "Laboratories accept both. Each test's page names the sample it needs.",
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
    strapline: "What low testosterone can feel like, and what a test measures.",
    intro:
      "Low testosterone (sometimes called low T or male hypogonadism) can cause a cluster of symptoms that build up gradually. Clinicians use a blood test to confirm whether levels are low.",
    biomarkers: [
      {
        name: "Total testosterone",
        what: "The headline measurement clinicians use to confirm low T.",
      },
      {
        name: "Free testosterone",
        what: "The active fraction. It can be low when total testosterone looks normal.",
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
      "Symptoms overlap with many other conditions (thyroid issues, low iron, depression). See your GP, who can look for the cause.",
      "Self-diagnosis from symptoms alone is unreliable. A laboratory result comes before any treatment.",
      "Some long-term illnesses are linked to low testosterone, and some medicines can lower it.",
    ],
    howItWorks: [
      "Make a symptom list: energy, libido, mood, recovery, body composition.",
      "Order a comprehensive male hormone panel and collect a morning sample.",
      "Read your report. Doctors usually advise a repeat test before any diagnosis.",
    ],
    faqs: [
      {
        q: "What are the most common symptoms of low testosterone?",
        a: "The British Society for Sexual Medicine lists erection problems, fewer morning erections and low sexual desire as the most common. Tiredness, mood changes and loss of muscle can also occur. Other conditions cause these too, so see your GP.",
      },
      {
        q: "At what age does testosterone start to decline?",
        a: "From around age 30 to 40, testosterone falls by about 1% a year. The NHS says this fall is unlikely to cause problems by itself.",
      },
      {
        q: "Can lifestyle changes improve testosterone?",
        a: "Obesity and long-term illness are linked to low testosterone. Ask your GP which changes could help you.",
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
      "How blood and saliva cortisol tests differ, why sample timing matters, what ACTH adds, and how to read the range on your report.",
    strapline:
      "Your body's primary stress hormone, and how laboratories measure it.",
    intro:
      "A cortisol test measures cortisol, your body's primary stress hormone, in blood, saliva or urine. Cortisol is highest in the early morning, so the best time for a blood sample is between 8am and 9am.",
    biomarkers: [
      {
        name: "Serum cortisol",
        what: "Total cortisol in the blood. This is the standard clinical measurement.",
      },
      {
        name: "Salivary cortisol",
        what: "Useful for assessing the diurnal rhythm across the day.",
      },
      {
        name: "ACTH",
        what: "Pituitary hormone that drives cortisol release. It is sometimes tested alongside cortisol.",
      },
    ],
    whyItMatters: [
      "Cortisol follows a daily curve: highest in the morning, lowest around midnight.",
      "Persistently high or low levels can point to adrenal or pituitary conditions that need medical assessment.",
      "Single readings have limited value without the time of the sample. Ask a clinician to interpret them.",
    ],
    howItWorks: [
      "Order a morning cortisol blood test or a multi-sample salivary kit.",
      "Collect according to instructions. Timing matters more than for most tests.",
      "Each test lists its own result time. A test's page says so where the provider includes a clinician's review.",
    ],
    faqs: [
      {
        q: "What is a normal morning cortisol level?",
        a: "Each laboratory sets its own range, and the range depends on the time of the sample. Always read the range printed on your own report.",
      },
      {
        q: "Should I test blood or saliva?",
        a: "Doctors use both. A blood sample shows your cortisol at one time. Some saliva kits take several samples across a day. Ask your GP which one answers your question.",
      },
      {
        q: "Can high cortisol cause weight gain?",
        a: "Yes, in Cushing's syndrome, a rare condition in which the body has too much cortisol. Body fat builds up on the chest, tummy, neck and upper back. Many other things cause weight gain, so see your GP.",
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
    strapline: "Ferritin shows how much iron your body has in store.",
    intro:
      "Ferritin is a protein that stores iron in your body. The British Society of Gastroenterology rates it above any other single marker for iron deficiency anaemia. A full iron profile also measures serum iron, transferrin and transferrin saturation to distinguish low stores from other causes of low iron.",
    biomarkers: [
      {
        name: "Ferritin",
        what: "The main store of iron in your body. Low ferritin points to low iron stores.",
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
        what: "Total iron-binding capacity: your blood's ability to bind iron.",
      },
    ],
    whyItMatters: [
      "Heavy periods and pregnancy are very common causes of iron deficiency anaemia.",
      "Ferritin can be falsely raised by inflammation, so a full iron profile is often more informative.",
      "Symptoms of iron deficiency anaemia include tiredness, breathlessness, pale skin and headaches.",
    ],
    howItWorks: [
      "Order a finger-prick or venous iron profile.",
      "Ask your provider whether to take iron tablets before the test.",
      "Each test lists its own result time. A test's page says so where the provider includes a clinician's review.",
    ],
    faqs: [
      {
        q: "What ferritin level is considered low?",
        a: "The British Society of Gastroenterology says a ferritin below 30 µg/L generally points to low iron stores, and below 15 µg/L to absent stores. Inflammation can hide low stores. Compare your result with the range on your report.",
      },
      {
        q: "Do I need to fast before an iron test?",
        a: "Follow the instructions your provider sends. Iron changes through the day, so some providers ask for a morning sample before you eat.",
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
      "A vitamin D blood test measures 25-hydroxyvitamin D (25-OH D), the form clinicians use to assess vitamin D status. In the UK, low levels are more common from January to March than in summer.",
    biomarkers: [
      {
        name: "25-OH Vitamin D",
        what: "The storage form of vitamin D and the standard clinical measurement.",
      },
    ],
    whyItMatters: [
      "Vitamin D helps keep your bones, teeth and muscles healthy.",
      "The NHS says everyone should consider a daily supplement of 10 micrograms in autumn and winter.",
      "Too much vitamin D over a long time can harm you. Ask your GP or a pharmacist about your dose.",
    ],
    howItWorks: [
      "Order a finger-prick home kit or a clinic venous draw from a UK provider.",
      "Take the sample. For a home kit, send it back as the instructions say.",
      "Each test lists its own result time. A test's page says so where the provider includes a clinician's review.",
    ],
    faqs: [
      {
        q: "What is a healthy vitamin D level?",
        a: "A level above 50 nmol/L is enough for almost everyone, and a level below 25 nmol/L is deficient. A level between the two may be too low for some people. Laboratories differ, so use the range on your report.",
      },
      {
        q: "How often should I test vitamin D?",
        a: "Ask your GP. Doctors do not test everyone. They check the level again after several months when they treat a low one.",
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
      "TSH, FT4, FT3 and thyroid antibodies, and what each marker tells you.",
    intro:
      "A thyroid test measures the hormones that regulate your metabolism. A basic thyroid screen looks at TSH (thyroid stimulating hormone), while an advanced panel adds FT4, FT3 and thyroid antibodies to give a complete picture of how your thyroid is functioning.",
    biomarkers: [
      {
        name: "TSH",
        what: "Made by the pituitary. NICE asks doctors to consider TSH alone first in most adults.",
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
      "About 1 in 20 people have a thyroid disorder. Symptoms overlap with those of other conditions, so see your GP.",
      "Doctors add FT4, and sometimes FT3, when TSH is outside the range.",
      "Thyroid results should always be interpreted by a clinician alongside symptoms.",
    ],
    howItWorks: [
      "Order a thyroid panel as a finger-prick home kit or clinic blood draw.",
      "Tell your provider if you take biotin. A high dose can make a thyroid result too high or too low.",
      "Each test lists its own result time. A test's page says so where the provider includes a clinician's review.",
    ],
    faqs: [
      {
        q: "What does a high TSH mean?",
        a: "A raised TSH usually suggests an underactive thyroid (hypothyroidism), as the pituitary increases TSH to try to stimulate more hormone production. A doctor checks FT4 before any diagnosis.",
      },
      {
        q: "TSH-only or full panel?",
        a: "NICE asks doctors to consider TSH alone first in most adults, then to add FT4, and sometimes FT3, if TSH is outside the range. A full panel measures them all at once. If you have symptoms, see your GP.",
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
      "A liver function test (LFT) is a blood test that checks how well your liver is working. It measures a panel of enzymes and proteins (ALT, AST, ALP, GGT, bilirubin and albumin) that can flag liver stress, damage or disease.",
    biomarkers: [
      {
        name: "ALT",
        what: "An enzyme released when liver cells are damaged. It is a sensitive marker of liver cell damage.",
      },
      { name: "AST", what: "Another liver enzyme, read alongside ALT." },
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
        what: "A breakdown product of red blood cells. High levels can cause jaundice.",
      },
      {
        name: "Albumin",
        what: "The main protein made by the liver. A low level can be a sign of long-standing liver disease, and has other causes too.",
      },
    ],
    whyItMatters: [
      "Many liver conditions cause no symptoms at first, so doctors use these markers when they look for one.",
      "Alcohol intake, certain medications and intense exercise can all temporarily affect LFT results.",
      "Results should always be interpreted alongside lifestyle and clinical history.",
    ],
    howItWorks: [
      "Order a liver function panel as a finger-prick home kit or clinic venous draw.",
      "Alcohol and hard exercise can change the result, so follow your provider's instructions.",
      "Each test lists its own result time. A test's page says so where the provider includes a clinician's review.",
    ],
    faqs: [
      {
        q: "What does a high ALT mean?",
        a: "Raised ALT usually indicates that liver cells are under stress. Causes include fatty liver, alcohol, some medicines, viral hepatitis and hard exercise. A clinician will normally repeat the test and look at the full panel before any conclusion.",
      },
      {
        q: "Do I need to fast?",
        a: "You do not need to fast for liver markers. If the panel also measures cholesterol or glucose, follow your provider's instructions.",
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
      "Creatinine, eGFR, urea and electrolytes: the standard kidney markers.",
    intro:
      "A kidney function test measures how well your kidneys are filtering waste. The standard panel includes creatinine, eGFR (estimated glomerular filtration rate), urea and electrolytes such as sodium and potassium.",
    biomarkers: [
      {
        name: "Creatinine",
        what: "A waste product cleared by the kidneys. It is the headline marker of kidney function.",
      },
      {
        name: "eGFR",
        what: "A calculation that estimates how well your kidneys are filtering blood.",
      },
      {
        name: "Urea",
        what: "Another waste product, affected by protein intake, hydration and kidney function.",
      },
      {
        name: "Sodium & potassium",
        what: "Electrolytes regulated by the kidneys.",
      },
    ],
    whyItMatters: [
      "Chronic kidney disease often causes no symptoms until its later stages.",
      "Hydration, diet and certain medications can affect kidney markers.",
      "If you have diabetes, high blood pressure, or a family history of advanced or inherited kidney disease, ask your GP about regular kidney tests.",
    ],
    howItWorks: [
      "Order a kidney function panel as a finger-prick home kit or clinic blood draw.",
      "Do not eat meat for at least 12 hours before the blood test, because it can change the result.",
      "Each test lists its own result time. A test's page says so where the provider includes a clinician's review.",
    ],
    faqs: [
      {
        q: "What is a normal eGFR?",
        a: "The NHS gives an eGFR above 90 ml a minute as the healthy range. A result from 60 to 89 can be normal when nothing else points to kidney disease. Below 60, a doctor repeats the test. Kidney disease is diagnosed only when the result stays low.",
      },
      {
        q: "Can dehydration affect kidney results?",
        a: "Yes. Dehydration can raise urea. Drink water as normal before the test unless your provider says otherwise.",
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
      "What CRP and hs-CRP measure, what a normal level is, what raises CRP, and how an illness changes the result.",
    strapline: "C-reactive protein, a marker of inflammation in the blood.",
    intro:
      "A CRP test measures C-reactive protein in your blood, a marker that rises with inflammation. A high-sensitivity CRP (hs-CRP) test measures lower levels. UK guidelines on heart risk do not advise doctors to use it.",
    biomarkers: [
      {
        name: "CRP",
        what: "Standard C-reactive protein. It rises with infection, injury or chronic inflammation.",
      },
      {
        name: "hs-CRP",
        what: "High-sensitivity CRP, which measures lower levels of the same protein.",
      },
    ],
    whyItMatters: [
      "CRP does not show what causes the inflammation.",
      "Acute infections or injuries can raise CRP sharply. Your GP can tell you when to test again.",
      "A doctor reads the result beside your symptoms and other tests.",
    ],
    howItWorks: [
      "Order CRP or hs-CRP as a standalone test or as part of a wellness panel.",
      "If you have been ill or injured, ask your GP or provider when to test.",
      "Each test lists its own result time. A test's page says so where the provider includes a clinician's review.",
    ],
    faqs: [
      {
        q: "What is a normal CRP level?",
        a: "Each laboratory sets its own range. South Tees Hospitals NHS Foundation Trust, for example, uses 0 to 5 mg/L. Compare your result with the range on your report.",
      },
      {
        q: "What raises CRP?",
        a: "Infection, recent surgery and long-term inflammatory conditions, such as rheumatoid arthritis, can all raise CRP.",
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
      {
        name: "tTG IgA",
        what: "An antibody test for coeliac disease. Keep eating gluten until you have had it.",
      },
    ],
    whyItMatters: [
      "See your GP about symptoms. Your GP can order antibody tests when you need them.",
      "Antibody tests are screening tools. A diagnosis always requires clinical assessment.",
      "Some antibodies can be positive in healthy people, so context matters.",
    ],
    howItWorks: [
      "Order a targeted autoimmune panel based on your symptoms (joints, thyroid, gut, skin).",
      "Most panels require a venous blood draw at a clinic rather than a finger-prick.",
      "Each test lists its own result time. A test's page says so where the provider includes a clinician's review.",
    ],
    faqs: [
      {
        q: "Can a single test diagnose an autoimmune condition?",
        a: "No. Antibody tests support diagnosis but are never used in isolation. A clinician will combine symptoms, examination and additional investigations before any diagnosis is made.",
      },
      {
        q: "Can I have a positive ANA but be healthy?",
        a: "Yes. Many healthy people test positive, more often older adults and pregnant women. The result needs interpretation in clinical context.",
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
      "Home testing: what works on a finger-prick sample and what does not.",
    intro:
      "A finger-prick blood test lets you collect a small blood sample at home, then post it to the provider's laboratory. Providers sell finger-prick kits for thyroid, vitamin, hormone, cholesterol and HbA1c tests.",
    biomarkers: [
      {
        name: "Thyroid (TSH, FT4, FT3)",
        what: "Routinely tested from a finger-prick sample.",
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
      "Some tests, such as most autoimmune panels and full hormone profiles, still require a venous sample.",
      "Following the collection instructions carefully avoids haemolysis (damaged sample) and a wasted kit.",
    ],
    howItWorks: [
      "Order a kit online. It arrives by post.",
      "Warm your hands, prick the side of a finger using the supplied lancet, and fill the small tube.",
      "Post the sample as the kit's instructions say. Each test lists its own result time. A test's page says so where the provider includes a clinician's review.",
    ],
    faqs: [
      {
        q: "Are finger-prick tests as accurate as venous tests?",
        a: "It depends on the test and on your sample. Ask the provider how its laboratory checks finger-prick samples. Some tests need a sample from a vein.",
      },
      {
        q: "What if I can't get enough blood?",
        a: "That depends on the provider. Check its terms before you order, or ask whether it replaces a kit when the lab cannot use your sample.",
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
      "Oestradiol, progesterone, LH, FSH, AMH and prolactin, and what each measures.",
    intro:
      "A female hormone test measures the hormones that regulate your menstrual cycle, fertility and perimenopause. The right panel and timing depend on what you're trying to understand: cycle health, fertility, perimenopause or PCOS.",
    biomarkers: [
      {
        name: "Oestradiol",
        what: "The main form of oestrogen. It changes across the cycle and falls in menopause.",
      },
      {
        name: "Progesterone",
        what: "Rises after ovulation. Tested in the mid-luteal phase to confirm ovulation.",
      },
      {
        name: "LH & FSH",
        what: "Pituitary hormones that drive the cycle. FSH rises and falls during perimenopause.",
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
      "Cycle timing matters. Some hormones change across your cycle, so a test may name the day for your sample.",
      "A single result rarely tells the full story. Clinicians often look at multiple hormones together.",
      "Symptoms (cycle changes, mood, sleep, hot flushes) are essential context alongside lab values.",
    ],
    howItWorks: [
      "Pick the panel that matches your goal: cycle health, fertility or perimenopause.",
      "Take the sample on the cycle day your provider names.",
      "Each test lists its own result time. A test's page says so where the provider includes a clinician's review.",
    ],
    faqs: [
      {
        q: "When in my cycle should I test hormones?",
        a: "Doctors test progesterone about day 21 of a 28-day cycle to see whether you have ovulated. AMH can be tested on any day. For LH, FSH and oestradiol, follow the instructions your provider sends.",
      },
      {
        q: "Can a blood test diagnose perimenopause?",
        a: "Not on its own. If you are 45 or over, doctors go by your age and symptoms and rarely need a blood test. If you are aged 40 to 45 and have symptoms, a GP may consider an FSH test.",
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
      "Alpha, beta and gamma globulins: what they measure and what the numbers suggest.",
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
        what: "Antibodies produced by the immune system: IgG, IgA and IgM. Reported individually on immunoglobulin panels.",
      },
    ],
    whyItMatters: [
      "Low globulin can suggest reduced protein production by the liver or protein loss through the kidneys or gut.",
      "High globulin can be linked to chronic inflammation, infection or immune-related conditions. A doctor will usually request protein electrophoresis to look closer.",
      "The A/G ratio adds context that either marker misses on its own. It is one reason laboratories report globulin on most liver function and general health panels.",
      "Results should always be interpreted by a qualified clinician alongside your symptoms, medications and other markers.",
    ],
    howItWorks: [
      "Order a general health, liver function or comprehensive wellness panel. Most include total protein, albumin and globulin as standard.",
      "Provide a venous blood sample at a clinic or via a home phlebotomy visit. Finger-prick kits can measure total protein and albumin but are less commonly used for detailed protein studies.",
      "Your report shows your levels against the laboratory reference range. Each test lists its own result time.",
    ],
    faqs: [
      {
        q: "What are globulins in a blood test?",
        a: "Globulins are a family of blood proteins made by the liver and immune system. They include transport proteins, acute-phase proteins and antibodies (immunoglobulins). On a standard UK blood test, globulin is reported as a single total figure derived from total protein minus albumin.",
      },
      {
        q: "What is a normal globulin level?",
        a: "Each laboratory sets its own range. Always read your result against the range printed on your report.",
      },
      {
        q: "What causes high globulin levels?",
        a: "Raised globulin can be linked to chronic inflammation, chronic infection or immune-related conditions. A clinician will usually arrange serum protein electrophoresis to see which fraction is elevated before drawing conclusions.",
      },
      {
        q: "What causes low globulin levels?",
        a: "Low globulin can point to reduced production by the liver, protein loss through the kidneys or digestive tract, or immune deficiency. A doctor reads it beside albumin, liver enzymes and your medical history.",
      },
      {
        q: "Which private blood tests include globulin?",
        a: "Globulin is included in most UK liver function tests, general health MOTs and comprehensive wellness panels. Compare prices and biomarkers on our comparison hub before booking.",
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
