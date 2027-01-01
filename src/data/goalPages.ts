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
        why: "Comprehensive baseline covering heart, liver, kidney, thyroid, and metabolic markers",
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
        why: "Insulin resistance is a key driver of accelerated ageing and chronic disease",
        keyBiomarkers: ["HbA1c", "Fasting Glucose", "Insulin"],
        searchQuery: "diabetes",
      },
      {
        name: "Vitamin & Mineral Panel",
        why: "Micronutrient status impacts immune function, energy, and cellular repair",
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
    shortDescription: "Maximise athletic output and recovery",
    explanation:
      "Whether you're a competitive athlete or a dedicated gym-goer, performance testing reveals what's happening beneath the surface. Hormonal balance, iron stores, inflammation, and metabolic efficiency all directly impact your training capacity, recovery speed, and injury risk. Testing removes guesswork from your programme.",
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
        why: "Iron deficiency impairs oxygen delivery and endurance before anaemia develops",
        keyBiomarkers: ["Ferritin", "Iron", "TIBC", "Transferrin Saturation"],
        searchQuery: "iron",
      },
      {
        name: "Male / Female Hormone Profile",
        why: "Hormonal balance directly affects muscle synthesis, recovery, and energy",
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
        why: "Thyroid controls metabolic rate. A thyroid problem can affect performance and recovery",
        keyBiomarkers: ["TSH", "Free T4", "Free T3"],
        searchQuery: "thyroid",
      },
    ],
    topTip:
      "Test during a training block baseline (not peak volume) for the most actionable results. Retest every 3–6 months.",
  },
  {
    slug: "weight-loss",
    name: "Weight Loss",
    icon: "🎯",
    colorHex: "#059669",
    shortDescription:
      "Understand what's working against your weight loss goals",
    explanation:
      "If you're eating well and exercising but not losing weight, there may be a medical reason. Thyroid disorders, insulin resistance, hormonal imbalances, and chronic inflammation can all make weight loss significantly harder. Testing identifies these barriers so you can discuss them with your GP.",
    recommendedTests: [
      {
        name: "Thyroid Function",
        why: "An underactive thyroid is one of the most common yet underdiagnosed barriers to weight loss",
        keyBiomarkers: ["TSH", "Free T4", "Free T3"],
        searchQuery: "thyroid",
      },
      {
        name: "Diabetes & Insulin Resistance",
        why: "Elevated insulin drives fat storage and makes weight loss physiologically harder",
        keyBiomarkers: ["HbA1c", "Fasting Glucose", "Insulin"],
        searchQuery: "diabetes",
      },
      {
        name: "Hormone Profile",
        why: "Cortisol, testosterone, and oestrogen imbalances all influence body composition",
        keyBiomarkers: ["Cortisol", "Testosterone", "Oestradiol", "SHBG"],
        searchQuery: "hormone",
      },
      {
        name: "Lipid Profile",
        why: "Cholesterol and triglycerides help assess metabolic health and cardiovascular risk",
        keyBiomarkers: ["Total Cholesterol", "LDL", "HDL", "Triglycerides"],
        searchQuery: "cholesterol",
      },
    ],
    topTip:
      "Combine testing with a food diary for 2 weeks before your appointment. Context makes results far more actionable.",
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
        why: "Age- and gender-appropriate screening covering the most important health markers",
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
        why: "Measures tumour markers linked to prostate, ovarian and bowel cancer. A raised marker is not a diagnosis",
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
