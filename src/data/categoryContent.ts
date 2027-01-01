import { ownEntry } from "@/lib/own-entry";

// SEO-optimised content for category landing pages

export interface CategoryContent {
  id: string;
  name: string;
  slug: string;
  title: string;
  metaDescription: string;
  heroTitle: string;
  heroSubtitle: string;
  introduction: string;
  benefits: {
    title: string;
    description: string;
    icon: string;
  }[];
  healthConcerns: string[]; /** Who the tests are for, in plain words. It never says who should test. */
  whoItIsFor: string[];
  faqs: {
    question: string;
    answer: string;
  }[];
  relatedCategories: string[];
  keywords: string[];
}

const categoryContent: Record<string, CategoryContent> = {
  hormones: {
    id: "hormones",
    name: "Hormone tests",
    slug: "hormones",
    title: "Hormone blood tests UK | Compare prices | YourHealth Checkup",
    metaDescription:
      "Compare hormone blood tests from UK private providers. Check testosterone, oestrogen, cortisol and more.",
    heroTitle: "Hormone tests",
    heroSubtitle: "Compare hormone tests from UK providers",
    introduction:
      "Hormones are chemical messengers that regulate virtually every function in your body, from metabolism and mood to sleep and reproduction. A hormone blood test measures the level of one or more of them. Our platform compares hormone tests from UK providers by price, biomarkers, sample and result time.",
    benefits: [
      {
        title: "Understand your balance",
        description: "See the level of each hormone the test measures.",
        icon: "Scale",
      },
      {
        title: "Track changes over time",
        description:
          "Monitor how your hormone levels change with age, lifestyle modifications, or treatment.",
        icon: "TrendingUp",
      },
      {
        title: "What a result means",
        description:
          "A result outside the range is a reason to see your GP. The test does not give a diagnosis.",
        icon: "Sparkles",
      },
    ],
    healthConcerns: [
      "Unexplained fatigue or low energy",
      "Mood swings or anxiety",
      "Weight gain or difficulty losing weight",
      "Hair loss or thinning",
      "Low libido or sexual dysfunction",
      "Irregular periods or fertility concerns",
      "Sleep disturbances",
      "Brain fog or concentration issues",
    ],
    whoItIsFor: [
      "Adults who want to see the level of a hormone",
      "People on hormone treatment, with their clinician's advice",
      "If you have symptoms, see your GP first",
    ],
    faqs: [
      {
        question: "What hormones are typically tested in a hormone panel?",
        answer:
          "That depends on the panel. Examples are testosterone, oestradiol, progesterone, cortisol and thyroid hormones. Each test's page lists what it measures.",
      },
      {
        question: "When is the best time to test hormones?",
        answer:
          "Testosterone and cortisol are highest in the morning, so a test may ask for a morning sample. Doctors test progesterone about day 21 of a 28-day cycle to see whether you have ovulated. Follow the instructions your provider sends.",
      },
      {
        question: "Do I need to fast before a hormone test?",
        answer:
          "Follow the instructions your provider sends. A panel that also measures glucose or cholesterol may ask you to fast.",
      },
      {
        question: "How long do hormone test results take?",
        answer:
          "It depends on the test and its provider. Each test's page shows the time its provider states.",
      },
    ],
    relatedCategories: ["thyroid", "womens-health", "mens-health", "fertility"],
    keywords: [
      "hormone test",
      "testosterone test",
      "oestrogen test",
      "cortisol test",
      "hormone panel UK",
      "private hormone test",
    ],
  },

  thyroid: {
    id: "thyroid",
    name: "Thyroid tests",
    slug: "thyroid",
    title: "Thyroid function tests UK | Compare prices | YourHealth Checkup",
    metaDescription:
      "Compare thyroid blood tests from UK providers. See which measure TSH, T3, T4 and thyroid antibodies.",
    heroTitle: "Thyroid tests",
    heroSubtitle: "Compare tests that measure thyroid hormones and antibodies",
    introduction:
      "Your thyroid gland controls your metabolism, affecting everything from your weight and energy levels to your heart rate and body temperature. About 1 in 20 people have a thyroid disorder. Compare thyroid tests from UK providers by biomarkers, sample method, result times and price.",
    benefits: [
      {
        title: "More than TSH",
        description:
          "Some panels measure T3, T4 and thyroid antibodies as well as TSH.",
        icon: "Activity",
      },
      {
        title: "What a result means",
        description:
          "A result outside the range is a reason to see your GP. The test does not give a diagnosis.",
        icon: "Search",
      },
      {
        title: "Monitor treatment",
        description:
          "Compare one result with the next. Your GP arranges the tests your treatment needs.",
        icon: "LineChart",
      },
    ],
    healthConcerns: [
      "Unexplained weight changes",
      "Constant fatigue or lethargy",
      "Feeling cold all the time",
      "Hair loss or dry skin",
      "Slow heart rate or palpitations",
      "Constipation or digestive issues",
      "Depression or mood changes",
      "Family history of thyroid problems",
    ],
    whoItIsFor: [
      "Adults who want to see their thyroid hormone levels",
      "People who take thyroid medicine, with their clinician's advice",
      "If you have symptoms, see your GP first",
    ],
    faqs: [
      {
        question: "What's the difference between TSH and full thyroid panel?",
        answer:
          "A TSH test measures thyroid-stimulating hormone. A high or low TSH can be a sign of an underactive or overactive thyroid. A full panel adds free T3, free T4 and thyroid antibodies, which help doctors diagnose autoimmune conditions such as Hashimoto's thyroiditis.",
      },
      {
        question: "Should I stop my thyroid medication before testing?",
        answer:
          "No. Do not stop your medicine unless your doctor tells you to. Ask your provider or pharmacist when to take your dose on the day of the test.",
      },
      {
        question: "Can I test for thyroid antibodies?",
        answer:
          "Yes. Some thyroid panels measure TPO and TG antibodies. They help doctors diagnose autoimmune thyroid conditions such as Hashimoto's thyroiditis and Graves' disease.",
      },
      {
        question: "How often should I test my thyroid?",
        answer:
          "If you take levothyroxine for an underactive thyroid, NICE asks doctors to consider a TSH test every three months until your level is stable, then once a year. Your GP arranges these tests. If you have symptoms, see your GP.",
      },
    ],
    relatedCategories: [
      "hormones",
      "general-health",
      "womens-health",
      "fatigue",
    ],
    keywords: [
      "thyroid test",
      "TSH test",
      "T3 T4 test",
      "thyroid function test UK",
      "thyroid antibodies test",
      "hypothyroid test",
    ],
  },

  "general-health": {
    id: "general-health",
    name: "General health",
    slug: "general-health",
    title:
      "General health blood tests UK | Full health checks | YourHealth Checkup",
    metaDescription:
      "Compare comprehensive health check blood tests from UK private providers. Cholesterol, liver, kidney function and more.",
    heroTitle: "General health tests",
    heroSubtitle:
      "Compare panels that measure several body systems in one test",
    introduction:
      "A general health blood test measures markers from several body systems on one day. Panels often cover liver function, kidney function, cholesterol, blood sugar and some vitamins. A result inside the range does not rule out illness, so see your GP about any symptom.",
    benefits: [
      {
        title: "Several markers in one test",
        description:
          "One panel can measure cholesterol, blood sugar, liver and kidney markers and some vitamins.",
        icon: "Heart",
      },
      {
        title: "What a result means",
        description:
          "A result outside the range is a reason to see your GP. The test does not give a diagnosis.",
        icon: "AlertCircle",
      },
      {
        title: "Baseline tracking",
        description:
          "Establish your personal health baseline and track changes over time.",
        icon: "BarChart3",
      },
    ],
    healthConcerns: [
      "Wanting a complete health check",
      "No specific symptoms but proactive about health",
      "Starting a new fitness or diet programme",
      "Family history of chronic conditions",
      "Preparing for life insurance medical",
    ],
    whoItIsFor: [
      "Adults who want to see several markers in one test",
      "People who want a result to compare with a later one",
      "If you have symptoms, see your GP first",
    ],
    faqs: [
      {
        question: "How many biomarkers are in a general health test?",
        answer:
          "It varies. Each test's page gives its number of biomarkers and lists them. Panels often cover liver and kidney function, cholesterol, blood sugar, blood cells, iron and some vitamins.",
      },
      {
        question: "Do I need to fast before a general health blood test?",
        answer:
          "Some panels ask you to fast. You can drink water while you fast. Follow the instructions your provider sends.",
      },
      {
        question: "How often should I have a general health check?",
        answer:
          "No rule fits everyone. In England the NHS invites adults aged 40 to 74 to a free NHS Health Check every five years. The invitation leaves out people who take statins or already have certain conditions, such as diabetes or heart disease. If you have a condition or a risk factor, ask your GP how often to test.",
      },
      {
        question: "What do abnormal results mean?",
        answer:
          "Abnormal results don't always indicate a problem - they may be normal for you. Compare your result with the reference range on your report. Some tests include a clinical review, and a test's page says so where the provider states it. Always discuss concerning results with a healthcare professional.",
      },
    ],
    relatedCategories: ["heart-health", "diabetes", "vitamins", "liver-kidney"],
    keywords: [
      "health check blood test",
      "full health MOT",
      "comprehensive blood test UK",
      "private health screening",
    ],
  },

  "womens-health": {
    id: "womens-health",
    name: "Women's health tests",
    slug: "womens-health",
    title:
      "Women's health blood tests UK | hormone and fertility tests | YourHealth Checkup",
    metaDescription:
      "Compare women's health blood tests from UK providers. Check hormones, fertility and menopause markers.",
    heroTitle: "Women's health tests",
    heroSubtitle:
      "Comprehensive testing designed for women's unique health needs at every life stage",
    introduction:
      "Women's health testing addresses the unique hormonal and physiological needs at every life stage, from reproductive health and fertility to perimenopause and beyond. Compare women's health tests from UK providers, including hormone, fertility and menopause panels, by biomarkers, sample method and price.",
    benefits: [
      {
        title: "Life stage support",
        description:
          "Tests designed for every stage - from fertility planning to menopause management.",
        icon: "Heart",
      },
      {
        title: "Hormone insights",
        description: "See the level of each hormone the test measures.",
        icon: "Activity",
      },
      {
        title: "Fertility assessment",
        description:
          "Some tests measure AMH, a marker of ovarian reserve. It does not predict whether you will conceive naturally.",
        icon: "Baby",
      },
    ],
    healthConcerns: [
      "Irregular or painful periods",
      "PCOS symptoms",
      "Planning pregnancy",
      "Perimenopause or menopause symptoms",
      "Low energy or mood changes",
      "Unexplained weight changes",
      "Hair thinning or skin changes",
      "Low libido",
    ],
    whoItIsFor: [
      "Women who want to compare hormone, fertility and menopause panels",
      "Women on hormone replacement therapy, with their clinician's advice",
      "If you have symptoms, see your GP first",
    ],
    faqs: [
      {
        question: "When should I take a women's hormone test?",
        answer:
          "Timing depends on the hormone. Doctors test progesterone about day 21 of a 28-day cycle to see whether you have ovulated. AMH can be tested on any day. For other hormones, follow the instructions your provider sends.",
      },
      {
        question: "Can I test for menopause at home?",
        answer:
          "Home kits can measure FSH, LH and oestradiol. If you are 45 or over, doctors rarely need a blood test and go by your age and symptoms. Talk to your GP about your symptoms.",
      },
      {
        question: "Do I need tests before I try to conceive?",
        answer:
          "Ask your GP, who can tell you whether a test would help. If you have tried to conceive for a year, see your GP. Go sooner if you are a woman aged 36 or over.",
      },
      {
        question: "Do the tests include a doctor's review?",
        answer:
          "That depends on the test. Some providers include a clinical review and some offer one for a fee. A test's page says so where the provider states it.",
      },
    ],
    relatedCategories: ["hormones", "fertility", "thyroid", "menopause"],
    keywords: [
      "women's health test",
      "female hormone test",
      "menopause test",
      "PCOS test",
      "fertility test UK",
      "perimenopause blood test",
    ],
  },

  "mens-health": {
    id: "mens-health",
    name: "Men's health tests",
    slug: "mens-health",
    title:
      "Men's health blood tests UK | testosterone and prostate tests | YourHealth Checkup",
    metaDescription:
      "Compare men's health blood tests from UK providers: testosterone, PSA and heart health markers.",
    heroTitle: "Men's health tests",
    heroSubtitle:
      "Comprehensive testing for men's unique health needs, from hormones to heart health",
    introduction:
      "Men's health testing focuses on the specific health concerns that affect men, including testosterone levels, prostate health, cardiovascular risk, and metabolic function. We compare men's health tests from UK providers by price, biomarkers, sample and result time.",
    benefits: [
      {
        title: "Testosterone insights",
        description:
          "See your total testosterone, and your free testosterone where the test measures it.",
        icon: "Zap",
      },
      {
        title: "PSA tests",
        description:
          "PSA can rise with prostate cancer and with other conditions. Talk to your GP before you choose a PSA test.",
        icon: "Shield",
      },
      {
        title: "Heart health focus",
        description:
          "Some men's panels measure cholesterol and other heart markers.",
        icon: "Heart",
      },
    ],
    healthConcerns: [
      "Low energy or fatigue",
      "Reduced libido or erectile issues",
      "Difficulty building muscle",
      "Mood changes or irritability",
      "Weight gain, especially around the middle",
      "Family history of prostate issues",
      "Sleep problems",
      "Reduced motivation or 'drive'",
    ],
    whoItIsFor: [
      "Men who want to compare testosterone, PSA and heart panels",
      "Men on testosterone treatment, with their clinician's advice",
      "Men who have talked to a GP about a PSA test",
      "If you have symptoms, see your GP first",
    ],
    faqs: [
      {
        question: "What testosterone level is considered low?",
        answer:
          "The British Society for Sexual Medicine treats a total testosterone below 12 nmol/L as low or borderline, and asks for a second test. From 8 to 12 nmol/L, it advises doctors to work out free testosterone as well. A doctor reads the result beside your symptoms.",
      },
      {
        question: "Can I ask for a PSA test?",
        answer:
          "Men, and anyone with a prostate, can ask a GP about a PSA test. The GP explains the benefits and risks first. If you are over 45 and you are Black, or your father or brother has had prostate cancer, speak to your GP about your risk.",
      },
      {
        question: "Is morning testing important for testosterone?",
        answer:
          "Yes. Testosterone is highest in the morning. The British Society for Sexual Medicine advises a sample between 7am and 11am, after a fast where possible.",
      },
      {
        question: "What's included in a comprehensive men's health test?",
        answer:
          "That depends on the panel. Examples are testosterone, PSA, cholesterol, liver and kidney markers, blood sugar and some vitamins. Each test's page lists what it measures.",
      },
    ],
    relatedCategories: [
      "hormones",
      "heart-health",
      "general-health",
      "sports-performance",
    ],
    keywords: [
      "men's health test",
      "testosterone test UK",
      "PSA test",
      "male hormone panel",
      "prostate test",
      "men's MOT blood test",
    ],
  },

  fertility: {
    id: "fertility",
    name: "Fertility tests",
    slug: "fertility",
    title:
      "Fertility blood tests UK | AMH & hormone tests | YourHealth Checkup",
    metaDescription:
      "Compare fertility blood tests from UK providers. Check AMH, FSH, LH and other reproductive hormones, with home kit and clinic options.",
    heroTitle: "Fertility tests",
    heroSubtitle: "Compare tests that measure reproductive hormones",
    introduction:
      "Fertility blood tests measure hormones such as AMH (Anti-Müllerian Hormone), FSH and LH. AMH is a marker of ovarian reserve. NICE tells doctors not to use it to predict natural conception. Our platform compares fertility tests from specialist UK providers.",
    benefits: [
      {
        title: "See your hormone levels",
        description: "See your AMH and other reproductive hormones, by test.",
        icon: "Baby",
      },
      {
        title: "Plan ahead",
        description:
          "Talk to a fertility clinic before you decide about timing or egg freezing.",
        icon: "Calendar",
      },
      {
        title: "What a result means",
        description:
          "Take your results to your GP or a fertility clinic. A test's page says so where the provider states that a clinician reviews them.",
        icon: "Users",
      },
    ],
    healthConcerns: [
      "Wanting to know fertility status",
      "Planning pregnancy in the future",
      "Irregular or absent periods",
      "Previous difficulty conceiving",
      "Considering egg freezing",
      "Family history of early menopause",
      "PCOS diagnosis or symptoms",
      "Age-related fertility concerns",
    ],
    whoItIsFor: [
      "Adults who want to see their reproductive hormone levels",
      "Women thinking about egg freezing, with a fertility clinic's advice",
      "If you have tried to conceive for a year, see your GP. Go sooner if you are a woman aged 36 or over.",
    ],
    faqs: [
      {
        question: "What is AMH and why is it important?",
        answer:
          "AMH (Anti-Müllerian Hormone) is a marker of ovarian reserve, the eggs you have left. It can be tested on any day of your cycle. Fertility clinics use it to predict how your ovaries will respond to treatment. NICE tells doctors not to use it to predict natural conception.",
      },
      {
        question: "When should I take a fertility test?",
        answer:
          "AMH can be tested on any day. Doctors test progesterone about day 21 of a 28-day cycle to see whether you have ovulated. For FSH and LH, follow the instructions your provider sends.",
      },
      {
        question: "Do fertility tests tell me if I can get pregnant?",
        answer:
          "No. They show hormone levels, and many other things affect conception. A result inside the range does not promise a pregnancy, and one outside it does not mean you cannot conceive. Talk to your GP or a fertility clinic.",
      },
      {
        question: "Should my partner also be tested?",
        answer:
          "Yes. A fertility problem can affect either partner, or both. Male fertility tests measure hormones in the blood or look at a sperm sample. Each test's page lists what it measures.",
      },
    ],
    relatedCategories: ["womens-health", "hormones", "mens-health", "pcos"],
    keywords: [
      "fertility test",
      "AMH test UK",
      "ovarian reserve test",
      "fertility MOT",
      "egg count test",
      "conception blood test",
    ],
  },

  "heart-health": {
    id: "heart-health",
    name: "Heart health",
    slug: "heart-health",
    title:
      "Heart health blood tests UK | Cholesterol & cardiac tests | YourHealth Checkup",
    metaDescription:
      "Compare heart health blood tests from UK providers. Check cholesterol, triglycerides, inflammation markers & cardiac risk.",
    heroTitle: "Heart health tests",
    heroSubtitle:
      "Compare tests that measure cholesterol and other heart markers",
    introduction:
      "Heart health blood tests measure markers such as cholesterol, triglycerides and inflammation, which doctors use to judge cardiovascular risk. We compare these tests from UK providers by price, biomarkers, sample and result time.",
    benefits: [
      {
        title: "One part of your risk",
        description:
          "Doctors use your cholesterol with other facts about you to work out your risk.",
        icon: "Heart",
      },
      {
        title: "Beyond basic cholesterol",
        description:
          "Some tests add ApoB, Lp(a) or hs-CRP, a marker of inflammation.",
        icon: "Activity",
      },
      {
        title: "Track progress",
        description:
          "Monitor how diet, exercise, and medication affect your heart health markers.",
        icon: "TrendingUp",
      },
    ],
    healthConcerns: [
      "High cholesterol or family history",
      "High blood pressure",
      "Overweight or obesity",
      "Sedentary lifestyle",
      "Smoker or former smoker",
      "Diabetes or pre-diabetes",
      "Stress or anxiety",
      "Poor diet high in saturated fats",
    ],
    whoItIsFor: [
      "Adults who want to see their cholesterol and other heart markers",
      "People who take cholesterol medicine, with their clinician's advice",
      "People who are changing what they eat or how active they are",
      "If you have symptoms, see your GP first",
    ],
    faqs: [
      {
        question: "What's the difference between good and bad cholesterol?",
        answer:
          "LDL ('bad' cholesterol) can build up in artery walls. HDL ('good' cholesterol) carries cholesterol back to the liver. As a guide for healthy adults, HEART UK gives LDL below 3.0 mmol/L, and HDL above 1.0 mmol/L for men and 1.2 mmol/L for women.",
      },
      {
        question: "Do I need to fast for a cholesterol test?",
        answer:
          "Most people do not need to. Some tests ask you to fast for up to 12 hours before the sample. Follow the instructions your provider sends.",
      },
      {
        question: "What are advanced cardiac markers?",
        answer:
          "Some tests add apolipoprotein B, Lp(a), hs-CRP (a marker of inflammation) or LDL particle size. Ask your GP what a result means for your risk.",
      },
      {
        question: "How often should I test heart health markers?",
        answer:
          "Ask your GP. In England the NHS Health Check includes a cholesterol test every five years for adults aged 40 to 74. It leaves out people who take statins or already have certain conditions, and their GP decides how often to test.",
      },
    ],
    relatedCategories: [
      "general-health",
      "diabetes",
      "inflammation",
      "liver-kidney",
    ],
    keywords: [
      "cholesterol test",
      "heart health blood test",
      "lipid panel UK",
      "cardiac risk test",
      "cardiovascular screening",
      "triglycerides test",
    ],
  },

  diabetes: {
    id: "diabetes",
    name: "Diabetes tests",
    slug: "diabetes",
    title:
      "Diabetes blood tests UK | HbA1c & glucose tests | YourHealth Checkup",
    metaDescription:
      "Compare diabetes blood tests from UK providers. See which measure HbA1c, fasting glucose and insulin resistance.",
    heroTitle: "Diabetes tests",
    heroSubtitle: "Compare tests that measure blood sugar",
    introduction:
      "Blood tests for diabetes measure how your body manages blood sugar. We compare them from UK providers, for a first check or to monitor a condition you know about. Your GP confirms a diagnosis.",
    benefits: [
      {
        title: "What a result means",
        description:
          "A raised result is a reason to see your GP, who can repeat the test and confirm it.",
        icon: "AlertCircle",
      },
      {
        title: "Monitor control",
        description: "HbA1c shows your average blood sugar over 2 to 3 months.",
        icon: "LineChart",
      },
      {
        title: "Beyond HbA1c",
        description: "Some tests also measure fasting glucose or insulin.",
        icon: "Activity",
      },
    ],
    healthConcerns: [
      "Family history of diabetes",
      "Overweight or obesity",
      "Excessive thirst or urination",
      "Unexplained fatigue",
      "Slow-healing wounds",
      "Tingling in hands or feet",
      "Previous gestational diabetes",
      "PCOS diagnosis",
    ],
    whoItIsFor: [
      "Adults who want to see their average blood sugar",
      "People with diabetes or pre-diabetes, beside the tests their care team arranges",
      "If you have symptoms, see your GP first",
    ],
    faqs: [
      {
        question: "What's the difference between HbA1c and fasting glucose?",
        answer:
          "Fasting glucose shows blood sugar at one point in time. HbA1c shows your average blood sugar over the last 2 to 3 months. The NHS describes an HbA1c below 42 mmol/mol as normal. From 42 to 47 mmol/mol you may be at risk of diabetes, and at 48 mmol/mol or above you may have it. Your GP confirms a diagnosis.",
      },
      {
        question: "Do I need to fast for diabetes tests?",
        answer:
          "You can eat and drink as normal before an HbA1c test. A fasting glucose test asks you to fast. Follow the instructions your provider sends.",
      },
      {
        question: "What is insulin resistance?",
        answer:
          "Insulin resistance means your cells do not respond well to insulin. Some panels measure fasting insulin and glucose and report a score called HOMA-IR. Ask your GP what the score means for you.",
      },
      {
        question: "How often do people with diabetes have an HbA1c test?",
        answer:
          "People with diabetes usually have one every 3 to 6 months. Your care team arranges the test and decides how often you need it.",
      },
    ],
    relatedCategories: [
      "general-health",
      "heart-health",
      "weight-management",
      "metabolic",
    ],
    keywords: [
      "diabetes test",
      "HbA1c test UK",
      "blood sugar test",
      "pre-diabetes screening",
      "glucose test",
      "insulin resistance test",
    ],
  },

  vitamins: {
    id: "vitamins",
    name: "Vitamin tests",
    slug: "vitamins",
    title:
      "Vitamin & mineral blood tests UK | Deficiency tests | YourHealth Checkup",
    metaDescription:
      "Compare vitamin and mineral blood tests from UK providers. Check vitamin D, B12, iron, folate & more.",
    heroTitle: "Vitamin and mineral tests",
    heroSubtitle: "Compare tests that measure vitamin and mineral levels",
    introduction:
      "Your body needs small amounts of vitamins and minerals. A national survey from 2019 to 2023 found low vitamin D in 18% of UK adults aged 19 to 64. Vegans can run low on vitamin B12 if they eat no fortified food and take no supplement. A blood test measures your levels. Ask your GP or a pharmacist before you take a supplement.",
    benefits: [
      {
        title: "See your levels",
        description:
          "Your report shows each level beside the laboratory's range.",
        icon: "Search",
      },
      {
        title: "Optimise supplementation",
        description:
          "A result shows which levels are low. Ask your GP or a pharmacist before you take a supplement.",
        icon: "Pill",
      },
      {
        title: "Look into tiredness",
        description:
          "Low iron, vitamin B12 or folate can cause tiredness. So can many other things, so see your GP.",
        icon: "Zap",
      },
    ],
    healthConcerns: [
      "Persistent fatigue or low energy",
      "Brain fog or concentration issues",
      "Frequent illness or slow recovery",
      "Muscle weakness or cramps",
      "Hair loss or brittle nails",
      "Mood changes or depression",
      "Dietary restrictions (vegan, vegetarian)",
      "Limited sun exposure",
    ],
    whoItIsFor: [
      "Adults who want to see their vitamin and mineral levels",
      "Vegans who want to check their vitamin B12",
      "If you have symptoms, see your GP first",
    ],
    faqs: [
      {
        question: "How common is low vitamin D in the UK?",
        answer:
          "A national survey from 2019 to 2023 found a level below 25 nmol/L in 18% of UK adults aged 19 to 64, and in 12% of those aged 65 or over. Low levels were more common from January to March than in summer.",
      },
      {
        question: "What vitamin D level is enough?",
        answer:
          "A level above 50 nmol/L is enough for almost everyone, and a level below 25 nmol/L is deficient. A level between the two may be too low for some people. Laboratories differ, so use the range on your report.",
      },
      {
        question: "Should I stop supplements before testing?",
        answer:
          "Follow the instructions your provider sends. Ask your GP or a pharmacist before you stop anything a doctor told you to take.",
      },
      {
        question: "Can I test multiple vitamins at once?",
        answer:
          "Yes, many providers offer comprehensive vitamin panels testing D, B12, folate, iron, and more in a single test. This is often more cost-effective than individual tests.",
      },
    ],
    relatedCategories: ["general-health", "fatigue", "immunity", "bone-health"],
    keywords: [
      "vitamin test",
      "vitamin D test UK",
      "B12 test",
      "iron deficiency test",
      "mineral test",
      "nutritional blood test",
    ],
  },

  "cancer-screening": {
    id: "cancer-screening",
    name: "Cancer screening",
    slug: "cancer-screening",
    title:
      "Cancer marker blood tests UK | PSA, CEA & CA125 | YourHealth Checkup",
    metaDescription:
      "Compare cancer screening blood tests from UK providers. Check PSA, CEA, CA125 & other tumour markers.",
    heroTitle: "Cancer screening tests",
    heroSubtitle: "Compare blood tests that measure tumour markers",
    introduction:
      "Tumour markers are substances in the blood that some cancers raise. Other conditions raise them too, and a normal result does not rule cancer out. We compare these tests from UK providers. See your GP about any symptom, whatever the result.",
    benefits: [
      {
        title: "What a raised marker means",
        description:
          "It does not mean you have cancer. Other conditions raise the same markers, so see your GP.",
        icon: "Search",
      },
      {
        title: "Monitor treatment",
        description:
          "Hospital teams use some markers to follow cancer during and after treatment.",
        icon: "Activity",
      },
      {
        title: "What a normal result means",
        description:
          "It does not rule cancer out. Keep NHS screening appointments and report any symptom.",
        icon: "Shield",
      },
    ],
    healthConcerns: [
      "Family history of cancer",
      "Follow-up after cancer treatment",
    ],
    whoItIsFor: [
      "Adults who have talked to a GP about a tumour marker test",
      "People in follow-up after cancer, when their hospital team advises it",
      "If you have a symptom, see your GP. Do not wait for a private test",
    ],
    faqs: [
      {
        question: "Can blood tests detect cancer?",
        answer:
          "No tumour marker can diagnose cancer on its own, and none is accurate enough to screen everyone. Some cancers raise a marker and so do other conditions, so a raised result needs more tests. A normal result does not rule cancer out.",
      },
      {
        question: "What is PSA testing?",
        answer:
          "PSA (Prostate-Specific Antigen) is a protein produced by the prostate. Elevated levels may indicate prostate cancer, but also benign conditions like enlarged prostate. Men, and anyone with a prostate, can ask a GP about a PSA test.",
      },
      {
        question: "What does CA125 test for?",
        answer:
          "CA125 is a protein that often rises with ovarian cancer. Endometriosis, pregnancy and periods can raise it too. Doctors use it when symptoms suggest ovarian cancer. In a UK trial, screening women with it did not cut deaths from ovarian cancer.",
      },
      {
        question: "How often should I test cancer markers?",
        answer:
          "Ask your GP before you book one. If you have had cancer, your hospital team decides which markers to test and when.",
      },
    ],
    relatedCategories: [
      "mens-health",
      "womens-health",
      "general-health",
      "inflammation",
    ],
    keywords: [
      "cancer blood test",
      "tumour marker test",
      "PSA test UK",
      "CA125 test",
      "CEA test",
      "cancer screening blood test",
    ],
  },
};

export const getCategoryContent = (slug: string): CategoryContent | null => {
  // Normalise the slug
  const normalisedSlug = slug
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/'/g, "");

  // Try direct match
  const direct = ownEntry(categoryContent, normalisedSlug);
  if (direct) return direct;

  // Try matching by name or alternative slugs
  const slugMappings: Record<string, string> = {
    hormone: "hormones",
    "hormone-tests": "hormones",
    "thyroid-tests": "thyroid",
    "thyroid-function": "thyroid",
    general: "general-health",
    "health-check": "general-health",
    womens: "womens-health",
    women: "womens-health",
    female: "womens-health",
    mens: "mens-health",
    men: "mens-health",
    male: "mens-health",
    "fertility-tests": "fertility",
    heart: "heart-health",
    cardiac: "heart-health",
    cholesterol: "heart-health",
    "diabetes-tests": "diabetes",
    "blood-sugar": "diabetes",
    vitamin: "vitamins",
    minerals: "vitamins",
    nutritional: "vitamins",
    cancer: "cancer-screening",
    "cancer-markers": "cancer-screening",
    "tumour-markers": "cancer-screening",
  };

  const mappedSlug = ownEntry(slugMappings, normalisedSlug);
  return (mappedSlug && ownEntry(categoryContent, mappedSlug)) || null;
};
