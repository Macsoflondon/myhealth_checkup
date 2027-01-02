export interface GoalPageData {
  slug: string;
  name: string;
  icon: string;
  colorHex: string;
  shortDescription: string;
  explanation: string;
  recommendedTests: {
    name: string;
    why: string;
    keyBiomarkers: string[];
    searchQuery: string;
  }[];
  topTip: string;
}

export const goalPages: GoalPageData[] = [
  {
    slug: "longevity",
    name: "Longevity",
    icon: "🧬",
    colorHex: "#22c0d4",
    shortDescription:
      "Compare panels that cover heart, metabolic and organ markers",
    explanation:
      "Longevity panels measure markers of cardiovascular risk, blood sugar, inflammation and organ function. Doctors use some of these to judge risk. No blood test can tell you how long you will live. Discuss a result outside the range with your GP.",
    recommendedTests: [
      {
        name: "Advanced Health Check",
        why: "Measures heart, liver, kidney, thyroid and blood sugar markers, by test",
        keyBiomarkers: [
          "HbA1c",
          "Cholesterol",
          "Liver Function",
          "Kidney Function",
          "CRP",
        ],
        searchQuery: "advanced+health",
      },
      {
        name: "Heart Health",
        why: "Cholesterol and other heart markers show risk factors you can discuss with your GP",
        keyBiomarkers: [
          "Total Cholesterol",
          "LDL",
          "HDL",
          "Triglycerides",
          "ApoB",
          "Lp(a)",
        ],
        searchQuery: "heart+health",
      },
      {
        name: "Diabetes Check (HbA1c)",
        why: "Shows your average blood sugar over 2 to 3 months",
        keyBiomarkers: ["HbA1c", "Fasting Glucose", "Insulin"],
        searchQuery: "diabetes",
      },
      {
        name: "Vitamin & Mineral Panel",
        why: "Measures vitamins and minerals, such as vitamin D, B12 and ferritin",
        keyBiomarkers: [
          "Vitamin D",
          "Vitamin B12",
          "Folate",
          "Ferritin",
          "Magnesium",
        ],
        searchQuery: "vitamin",
      },
    ],
    topTip:
      "Look at the trend over several results, not at one. Ask your GP how often to test.",
  },
  {
    slug: "performance",
    name: "Performance",
    icon: "⚡",
    colorHex: "#e70d69",
    shortDescription: "Compare panels for people who train",
    explanation:
      "Sports panels measure markers such as hormones, iron stores, inflammation and muscle enzymes. They do not predict your performance or your risk of injury. Take a result outside the range to your GP.",
    recommendedTests: [
      {
        name: "Sports Performance Panel",
        why: "For athletes. Covers hormones, iron, inflammation, and metabolic markers",
        keyBiomarkers: [
          "Testosterone",
          "Cortisol",
          "Ferritin",
          "CRP",
          "CK",
          "Vitamin D",
        ],
        searchQuery: "sports+performance",
      },
      {
        name: "Iron Profile",
        why: "Ferritin shows your iron stores. Your red blood cells need iron to carry oxygen",
        keyBiomarkers: ["Ferritin", "Iron", "TIBC", "Transferrin Saturation"],
        searchQuery: "iron",
      },
      {
        name: "Male / Female Hormone Profile",
        why: "Measures hormones such as testosterone, cortisol and oestradiol",
        keyBiomarkers: [
          "Testosterone",
          "Cortisol",
          "SHBG",
          "Oestradiol",
          "DHEA-S",
        ],
        searchQuery: "hormone",
      },
      {
        name: "Thyroid Function",
        why: "Thyroid hormones affect how fast your body uses energy",
        keyBiomarkers: ["TSH", "Free T4", "Free T3"],
        searchQuery: "thyroid",
      },
    ],
    topTip:
      "Hard exercise can change some results, so ask the provider when to test around your training.",
  },
  {
    slug: "weight-loss",
    name: "Weight Loss",
    icon: "🎯",
    colorHex: "#059669",
    shortDescription: "Compare panels for weight and blood sugar",
    explanation:
      "Many things affect your weight. An underactive thyroid can cause weight gain, and a blood test can help your GP look for it. Talk to your GP about weight you cannot explain.",
    recommendedTests: [
      {
        name: "Thyroid Function",
        why: "An underactive thyroid can cause weight gain",
        keyBiomarkers: ["TSH", "Free T4", "Free T3"],
        searchQuery: "thyroid",
      },
      {
        name: "Diabetes & Insulin Resistance",
        why: "HbA1c shows your average blood sugar over 2 to 3 months",
        keyBiomarkers: ["HbA1c", "Fasting Glucose", "Insulin"],
        searchQuery: "diabetes",
      },
      {
        name: "Hormone Profile",
        why: "Measures hormones such as testosterone, oestradiol and cortisol",
        keyBiomarkers: ["Cortisol", "Testosterone", "Oestradiol", "SHBG"],
        searchQuery: "hormone",
      },
      {
        name: "Lipid Profile",
        why: "Measures cholesterol and triglycerides, which doctors use to judge cardiovascular risk",
        keyBiomarkers: ["Total Cholesterol", "LDL", "HDL", "Triglycerides"],
        searchQuery: "cholesterol",
      },
    ],
    topTip:
      "Keep a diary of what you eat and how active you are, and take it to your GP with your result.",
  },
  {
    slug: "preventative-health",
    name: "Preventative Health",
    icon: "🛡️",
    colorHex: "#081129",
    shortDescription: "Compare panels for a general check",
    explanation:
      "Preventative panels measure markers linked to blood sugar, cholesterol, thyroid, liver and kidney function. A result outside the range is a reason to see your GP. A result inside it does not rule out illness, so keep your NHS screening appointments and report any symptom.",
    recommendedTests: [
      {
        name: "Well Man / Well Woman Check",
        why: "Measures several general health markers. Each test's page lists them",
        keyBiomarkers: [
          "Full Blood Count",
          "Liver Function",
          "Kidney Function",
          "Thyroid",
          "Cholesterol",
        ],
        searchQuery: "well+man",
      },
      {
        name: "Cancer Screening Panel",
        why: "Measures tumour markers linked to prostate, ovarian and bowel cancer. See your GP about the benefits and risks first",
        keyBiomarkers: ["PSA", "CA-125", "CEA"],
        searchQuery: "cancer",
      },
      {
        name: "Diabetes Check",
        why: "Shows your average blood sugar over 2 to 3 months",
        keyBiomarkers: ["HbA1c", "Fasting Glucose"],
        searchQuery: "diabetes",
      },
      {
        name: "Heart Health Check",
        why: "Measures cholesterol and triglycerides, which doctors use to judge cardiovascular risk",
        keyBiomarkers: [
          "Total Cholesterol",
          "LDL",
          "HDL",
          "Triglycerides",
          "CRP",
        ],
        searchQuery: "heart+health",
      },
    ],
    topTip:
      "If you are 40 to 74 and live in England, ask your GP surgery about the free NHS Health Check first. It leaves out people who take statins or already have certain conditions, such as diabetes or heart disease.",
  },
];
