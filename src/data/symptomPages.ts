export interface SymptomPageData {
  slug: string;
  name: string;
  icon: string;
  colorHex: string;
  shortDescription: string;
  clinicalExplanation: string;
  recommendedTests: {
    name: string;
    why: string;
    keyBiomarkers: string[];
    searchQuery: string;
  }[];
  whenToSeeGP: string;
}

export const symptomPages: SymptomPageData[] = [
  {
    slug: "fatigue",
    name: "Fatigue",
    icon: "🔋",
    colorHex: "#e70d69",
    shortDescription: "Persistent tiredness that doesn't improve with rest",
    clinicalExplanation:
      "Fatigue has many causes, such as poor sleep, stress, iron deficiency anaemia, an underactive thyroid, and low vitamin B12 or folate. A blood test can help your GP look for some of them.",
    recommendedTests: [
      {
        name: "Full blood count",
        why: "Measures your blood cells and haemoglobin, which doctors use to look for anaemia",
        keyBiomarkers: [
          "Haemoglobin",
          "Red blood cells",
          "White blood cells",
          "Platelets",
        ],
        searchQuery: "full+blood+count",
      },
      {
        name: "Thyroid function",
        why: "An underactive thyroid can cause tiredness",
        keyBiomarkers: ["TSH", "Free T4", "Free T3"],
        searchQuery: "thyroid",
      },
      {
        name: "Iron profile",
        why: "Iron deficiency anaemia can cause tiredness and a lack of energy",
        keyBiomarkers: ["Ferritin", "Iron", "TIBC", "Transferrin saturation"],
        searchQuery: "iron",
      },
      {
        name: "Vitamin D",
        why: "Measures your vitamin D level",
        keyBiomarkers: ["25-OH vitamin D"],
        searchQuery: "vitamin+d",
      },
      {
        name: "Vitamin B12 & folate",
        why: "Low B12 or folate can cause extreme tiredness",
        keyBiomarkers: ["Vitamin B12", "Folate"],
        searchQuery: "vitamin+b12",
      },
    ],
    whenToSeeGP:
      "See your GP if you have been tired for a few weeks and do not know why, or if you also have other symptoms, such as weight loss or a change in mood.",
  },
  {
    slug: "low-mood",
    name: "Low mood",
    icon: "😔",
    colorHex: "#7c3aed",
    shortDescription: "Persistent low mood, anxiety, or emotional changes",
    clinicalExplanation:
      "Low mood has many causes. An underactive thyroid can be one of them. A blood test can help your GP look for a physical cause. It cannot show whether you have depression.",
    recommendedTests: [
      {
        name: "Thyroid function",
        why: "An underactive thyroid can cause low mood, and an overactive one can cause anxiety",
        keyBiomarkers: ["TSH", "Free T4", "Free T3"],
        searchQuery: "thyroid",
      },
      {
        name: "Vitamin D",
        why: "Measures your vitamin D level",
        keyBiomarkers: ["25-OH vitamin D"],
        searchQuery: "vitamin+d",
      },
      {
        name: "Hormone profile",
        why: "Measures hormones such as testosterone, oestradiol and cortisol",
        keyBiomarkers: ["Testosterone", "Oestradiol", "Cortisol", "DHEA-S"],
        searchQuery: "hormone",
      },
      {
        name: "Full blood count",
        why: "Looks for anaemia, which can make you tired",
        keyBiomarkers: ["Haemoglobin", "Red blood cells", "MCV"],
        searchQuery: "full+blood+count",
      },
    ],
    whenToSeeGP:
      "If you are experiencing persistent low mood, thoughts of self-harm, or significant changes in sleep and appetite, please speak to your GP or contact the Samaritans (116 123) immediately.",
  },
  {
    slug: "hair-loss",
    name: "Hair loss",
    icon: "💇",
    colorHex: "#f59e0b",
    shortDescription: "Thinning hair, excessive shedding, or bald patches",
    clinicalExplanation:
      "Hair loss (alopecia) has many causes. Iron deficiency anaemia and thyroid problems are two of them. A blood test can help your GP look for these.",
    recommendedTests: [
      {
        name: "Iron profile",
        why: "Iron deficiency anaemia can cause hair loss",
        keyBiomarkers: ["Ferritin", "Iron", "TIBC"],
        searchQuery: "iron",
      },
      {
        name: "Thyroid function",
        why: "An underactive or an overactive thyroid can cause hair loss",
        keyBiomarkers: ["TSH", "Free T4", "Free T3"],
        searchQuery: "thyroid",
      },
      {
        name: "Hormone profile",
        why: "Measures androgens and other hormones, which change with PCOS and the menopause",
        keyBiomarkers: ["Testosterone", "DHEA-S", "Oestradiol", "SHBG"],
        searchQuery: "hormone",
      },
      {
        name: "Vitamin D test",
        why: "Measures your vitamin D level",
        keyBiomarkers: ["25-OH vitamin D"],
        searchQuery: "vitamin d",
      },
      {
        name: "Vitamin B12 test",
        why: "Measures your vitamin B12 level",
        keyBiomarkers: ["Vitamin B12"],
        searchQuery: "vitamin b12",
      },
    ],
    whenToSeeGP:
      "If you notice sudden patchy hair loss, complete loss of eyebrows/eyelashes, or scarring on the scalp, see your GP for specialist referral.",
  },
  {
    slug: "weight-gain",
    name: "Weight gain",
    icon: "⚖️",
    colorHex: "#22c0d4",
    shortDescription: "Unexplained weight gain or difficulty losing weight",
    clinicalExplanation:
      "Weight gain has many causes, and an underactive thyroid is one of them. A blood test can help your GP look for a medical cause. Discuss the result with your GP.",
    recommendedTests: [
      {
        name: "Thyroid function",
        why: "An underactive thyroid can cause weight gain",
        keyBiomarkers: ["TSH", "Free T4", "Free T3"],
        searchQuery: "thyroid",
      },
      {
        name: "Diabetes check (HbA1c)",
        why: "Shows your average blood sugar over 2 to 3 months",
        keyBiomarkers: ["HbA1c", "Fasting glucose", "Insulin"],
        searchQuery: "diabetes",
      },
      {
        name: "Hormone profile",
        why: "Measures hormones such as testosterone, oestradiol and cortisol",
        keyBiomarkers: ["Testosterone", "Oestradiol", "Cortisol", "SHBG"],
        searchQuery: "hormone",
      },
      {
        name: "Lipid profile",
        why: "Measures cholesterol and triglycerides, which doctors use to judge cardiovascular risk",
        keyBiomarkers: ["Total cholesterol", "LDL", "HDL", "Triglycerides"],
        searchQuery: "cholesterol",
      },
    ],
    whenToSeeGP:
      "If you've gained weight rapidly without dietary change, notice swelling in your face or limbs, or have a family history of thyroid disease, consult your GP.",
  },
  {
    slug: "low-libido",
    name: "Low libido",
    icon: "💜",
    colorHex: "#e70d69",
    shortDescription: "Reduced sex drive or changes in sexual function",
    clinicalExplanation:
      "Low libido has many causes. Low testosterone in men and an overactive thyroid are two of them. A blood test can help your GP look for these.",
    recommendedTests: [
      {
        name: "Male hormone profile",
        why: "Low testosterone can reduce sexual desire in men",
        keyBiomarkers: [
          "Total testosterone",
          "Free testosterone",
          "SHBG",
          "LH",
          "FSH",
        ],
        searchQuery: "male+hormone",
      },
      {
        name: "Female hormone profile",
        why: "Measures hormones that change with your cycle and the menopause",
        keyBiomarkers: ["Oestradiol", "Testosterone", "Progesterone", "SHBG"],
        searchQuery: "female+hormone",
      },
      {
        name: "Thyroid function",
        why: "An overactive thyroid can reduce your interest in sex",
        keyBiomarkers: ["TSH", "Free T4", "Free T3"],
        searchQuery: "thyroid",
      },
      {
        name: "Prolactin",
        why: "Measures prolactin, a hormone made by the pituitary gland",
        keyBiomarkers: ["Prolactin"],
        searchQuery: "prolactin",
      },
    ],
    whenToSeeGP:
      "If low libido is accompanied by erectile dysfunction, absent periods, or discharge from the nipples, seek medical advice promptly.",
  },
  {
    slug: "brain-fog",
    name: "Brain fog",
    icon: "🧠",
    colorHex: "#22c0d4",
    shortDescription: "Poor concentration, forgetfulness or slowed thinking",
    clinicalExplanation:
      "Brain fog describes difficulty concentrating, remembering or thinking clearly. It is not a diagnosis in itself. Low vitamin B12 and an underactive thyroid can both make it hard to concentrate. A blood test can help your GP look for these.",
    recommendedTests: [
      {
        name: "Vitamin B12 & folate",
        why: "Low vitamin B12 can affect memory and concentration",
        keyBiomarkers: ["Vitamin B12", "Active B12", "Folate"],
        searchQuery: "b12",
      },
      {
        name: "Thyroid function",
        why: "An underactive thyroid can make it hard to concentrate or think clearly",
        keyBiomarkers: ["TSH", "Free T4", "Free T3"],
        searchQuery: "thyroid",
      },
      {
        name: "Iron profile",
        why: "Measures your iron stores and the iron in your blood",
        keyBiomarkers: ["Ferritin", "Iron", "Transferrin saturation"],
        searchQuery: "iron",
      },
      {
        name: "Vitamin D",
        why: "Measures your vitamin D level",
        keyBiomarkers: ["25-OH vitamin D"],
        searchQuery: "vitamin+d",
      },
    ],
    whenToSeeGP:
      "If confusion comes on suddenly, or you notice slurred speech, facial drooping or weakness in an arm or leg, call 999 immediately. For memory problems that are getting worse over weeks or months, speak to your GP.",
  },
  {
    slug: "joint-pain",
    name: "Joint pain & stiffness",
    icon: "🦴",
    colorHex: "#081129",
    shortDescription: "Aching, swollen or stiff joints",
    clinicalExplanation:
      "Joint pain has many causes, from wear and tear to inflammation. Blood tests cannot replace a clinical examination or imaging, but they can measure markers of inflammation, check for antibodies associated with rheumatoid arthritis, and measure uric acid, which is raised in gout.",
    recommendedTests: [
      {
        name: "Arthritis screen",
        why: "Combines markers used to investigate inflammatory joint conditions",
        keyBiomarkers: ["Rheumatoid factor", "Anti-CCP", "CRP"],
        searchQuery: "arthritis",
      },
      {
        name: "Inflammation (CRP)",
        why: "C-reactive protein (CRP) rises when there is inflammation in the body",
        keyBiomarkers: ["CRP", "hs-CRP"],
        searchQuery: "crp",
      },
      {
        name: "Rheumatoid factor",
        why: "An antibody often present in rheumatoid arthritis",
        keyBiomarkers: ["Rheumatoid factor"],
        searchQuery: "rheumatoid",
      },
      {
        name: "Uric acid",
        why: "High uric acid levels are associated with gout",
        keyBiomarkers: ["Uric acid"],
        searchQuery: "uric+acid",
      },
    ],
    whenToSeeGP:
      "If a joint is hot and swollen, or you have joint pain and feel unwell or have a high temperature, ask for an urgent GP appointment or call NHS 111. See your GP if a joint is stiff for more than 30 minutes after you wake, or if the pain has not improved after 2 weeks of care at home.",
  },
  {
    slug: "bloating",
    name: "Bloating & digestive discomfort",
    icon: "🫄",
    colorHex: "#e70d69",
    shortDescription: "Ongoing bloating, wind or changes in bowel habit",
    clinicalExplanation:
      "Bloating has many causes, such as some foods, constipation and irritable bowel syndrome. Blood tests can check for coeliac disease (an immune reaction to gluten) and allergy antibodies, and look at liver function. Coeliac testing is only reliable while you are still eating gluten.",
    recommendedTests: [
      {
        name: "Coeliac screen",
        why: "Looks for antibodies linked to coeliac disease",
        keyBiomarkers: ["Tissue transglutaminase IgA (tTG)", "Total IgA"],
        searchQuery: "coeliac",
      },
      {
        name: "Allergy profile",
        why: "Measures IgE antibodies to common food and environmental allergens",
        keyBiomarkers: ["Total IgE", "Specific IgE"],
        searchQuery: "allergy",
      },
      {
        name: "Liver function",
        why: "Checks how well the liver is working",
        keyBiomarkers: ["ALT", "ALP", "GGT", "Bilirubin", "Albumin"],
        searchQuery: "liver",
      },
    ],
    whenToSeeGP:
      "See your GP if you have blood in your stools, unexplained weight loss, or a change in your bowel habit for 3 weeks or more. See your GP too if you feel bloated often. If you have bloating with vomiting, ask for an urgent GP appointment or call NHS 111.",
  },
  {
    slug: "hot-flushes",
    name: "Hot flushes & night sweats",
    icon: "🌡️",
    colorHex: "#22c0d4",
    shortDescription: "Sudden heat, sweating or disturbed sleep",
    clinicalExplanation:
      "Hot flushes and night sweats are common during perimenopause and menopause. If you are 45 or over, doctors go by your age and symptoms and rarely need a blood test. If you are younger, a GP may consider one. An overactive thyroid can also make you sweat.",
    recommendedTests: [
      {
        name: "Menopause hormone profile",
        why: "Measures the hormones that change through perimenopause",
        keyBiomarkers: ["FSH", "LH", "Oestradiol"],
        searchQuery: "menopause",
      },
      {
        name: "Female hormone profile",
        why: "A broader look at reproductive hormones",
        keyBiomarkers: [
          "Oestradiol",
          "Progesterone",
          "Testosterone",
          "Prolactin",
        ],
        searchQuery: "female+hormone",
      },
      {
        name: "Thyroid function",
        why: "An overactive thyroid can cause heat intolerance and sweating",
        keyBiomarkers: ["TSH", "Free T4", "Free T3"],
        searchQuery: "thyroid",
      },
    ],
    whenToSeeGP:
      "See your GP if night sweats come with unexplained weight loss, fever or swollen glands, or if bleeding returns after your periods have stopped.",
  },
  {
    slug: "frequent-illness",
    name: "Frequent infections",
    icon: "🛡️",
    colorHex: "#081129",
    shortDescription: "Catching colds often or slow to recover",
    clinicalExplanation:
      "Picking up infections often, or taking a long time to recover, can have many causes, including stress and poor sleep. Blood tests can look at white blood cells, which fight infection, and at iron and vitamin D.",
    recommendedTests: [
      {
        name: "Full blood count",
        why: "Measures white blood cells and checks for anaemia",
        keyBiomarkers: [
          "White blood cells",
          "Neutrophils",
          "Lymphocytes",
          "Haemoglobin",
        ],
        searchQuery: "full+blood+count",
      },
      {
        name: "Vitamin D",
        why: "Measures your vitamin D level, which is lower in winter",
        keyBiomarkers: ["25-OH vitamin D"],
        searchQuery: "vitamin+d",
      },
      {
        name: "Iron profile",
        why: "Iron deficiency anaemia can make you tired",
        keyBiomarkers: ["Ferritin", "Iron"],
        searchQuery: "iron",
      },
    ],
    whenToSeeGP:
      "See your GP if you need antibiotics repeatedly, have infections that keep returning, persistent mouth ulcers, or swollen glands that do not go down.",
  },
  {
    slug: "muscle-cramps",
    name: "Muscle weakness & cramps",
    icon: "💪",
    colorHex: "#e70d69",
    shortDescription: "Cramps, twitching or unexplained muscle weakness",
    clinicalExplanation:
      "Muscle cramps are common and often linked to exercise or dehydration. Blood tests can check minerals that muscles rely on, such as magnesium and calcium, and creatine kinase (CK), an enzyme released when muscle is damaged. Some medicines, including statins, can also affect muscles.",
    recommendedTests: [
      {
        name: "Magnesium",
        why: "Measures magnesium, a mineral your muscles use",
        keyBiomarkers: ["Magnesium"],
        searchQuery: "magnesium",
      },
      {
        name: "Creatine kinase",
        why: "Raised CK levels indicate muscle strain or damage",
        keyBiomarkers: ["Creatine kinase (CK)"],
        searchQuery: "creatine+kinase",
      },
      {
        name: "Sports profile",
        why: "Combines markers relevant to training, recovery and muscle health",
        keyBiomarkers: [
          "Creatine kinase",
          "Testosterone",
          "Cortisol",
          "Ferritin",
        ],
        searchQuery: "sports",
      },
      {
        name: "Vitamin D",
        why: "Vitamin D helps keep your muscles healthy",
        keyBiomarkers: ["25-OH vitamin D"],
        searchQuery: "vitamin+d",
      },
    ],
    whenToSeeGP:
      "Seek urgent medical advice if muscle pain comes with dark or tea-coloured urine. See your GP if weakness is getting worse, such as difficulty climbing stairs or rising from a chair.",
  },
  {
    slug: "irregular-periods",
    name: "Irregular or heavy periods",
    icon: "🩸",
    colorHex: "#22c0d4",
    shortDescription: "Unpredictable cycles or heavy bleeding",
    clinicalExplanation:
      "Irregular periods can be linked to hormonal conditions such as polycystic ovary syndrome (PCOS) or thyroid problems. Heavy periods can lower iron stores and lead to anaemia. Blood tests can measure reproductive hormones, thyroid function and iron levels.",
    recommendedTests: [
      {
        name: "PCOS profile",
        why: "Measures hormones commonly assessed when PCOS is being considered",
        keyBiomarkers: ["Testosterone", "SHBG", "LH", "FSH", "DHEA-S"],
        searchQuery: "pcos",
      },
      {
        name: "Female hormone profile",
        why: "Checks the hormones that regulate your cycle",
        keyBiomarkers: ["Oestradiol", "Progesterone", "LH", "FSH", "Prolactin"],
        searchQuery: "female+hormone",
      },
      {
        name: "Iron profile",
        why: "Heavy bleeding can reduce iron stores",
        keyBiomarkers: ["Ferritin", "Iron", "Haemoglobin"],
        searchQuery: "iron",
      },
      {
        name: "Thyroid function",
        why: "An underactive thyroid can cause irregular or heavy periods",
        keyBiomarkers: ["TSH", "Free T4"],
        searchQuery: "thyroid",
      },
    ],
    whenToSeeGP:
      "See your GP if you bleed between periods, after sex or after the menopause, or if you have severe pelvic pain. Seek urgent help for very heavy bleeding with dizziness or fainting.",
  },
  {
    slug: "sleep-problems",
    name: "Sleep problems",
    icon: "🌙",
    colorHex: "#081129",
    shortDescription:
      "Trouble getting to sleep, staying asleep or waking refreshed",
    clinicalExplanation:
      "Poor sleep has many causes, such as stress, noise, caffeine and alcohol. An overactive thyroid can also disturb sleep, and so can restless legs syndrome, which is linked to low iron.",
    recommendedTests: [
      {
        name: "Cortisol",
        why: "Measures the body's main stress hormone",
        keyBiomarkers: ["Cortisol"],
        searchQuery: "cortisol",
      },
      {
        name: "Thyroid function",
        why: "An overactive thyroid can make it hard to sleep",
        keyBiomarkers: ["TSH", "Free T4", "Free T3"],
        searchQuery: "thyroid",
      },
      {
        name: "Iron profile",
        why: "Low iron is linked to restless legs syndrome",
        keyBiomarkers: ["Ferritin", "Iron"],
        searchQuery: "iron",
      },
      {
        name: "Magnesium",
        why: "Magnesium plays a role in normal muscle and nerve function",
        keyBiomarkers: ["Magnesium"],
        searchQuery: "magnesium",
      },
    ],
    whenToSeeGP:
      "See your GP if you always feel very tired during the day, or if your breathing stops and starts or you gasp in your sleep. See your GP too if you have had trouble sleeping for months. Do not drive if you feel sleepy.",
  },
  {
    slug: "skin-breakouts",
    name: "Adult acne & skin breakouts",
    icon: "✨",
    colorHex: "#e70d69",
    shortDescription: "Persistent spots or breakouts in adulthood",
    clinicalExplanation:
      "Acne in adulthood can be influenced by hormones, particularly androgens such as testosterone. Blood tests can measure these hormones and sex hormone binding globulin (SHBG), a protein that affects how much hormone is active. Allergy and liver tests are sometimes considered alongside them.",
    recommendedTests: [
      {
        name: "Hormone profile",
        why: "Measures androgens linked to oil production in the skin",
        keyBiomarkers: [
          "Testosterone",
          "Free androgen index",
          "SHBG",
          "DHEA-S",
        ],
        searchQuery: "hormone",
      },
      {
        name: "Allergy profile",
        why: "Checks IgE antibodies to common allergens",
        keyBiomarkers: ["Total IgE", "Specific IgE"],
        searchQuery: "allergy",
      },
      {
        name: "Liver function",
        why: "Often checked before and during some acne treatments",
        keyBiomarkers: ["ALT", "ALP", "GGT", "Bilirubin"],
        searchQuery: "liver",
      },
    ],
    whenToSeeGP:
      "See your GP if acne is painful, leaving scars or affecting your wellbeing, or if it comes with excess hair growth or irregular periods. Seek urgent help for a sudden widespread or blistering rash.",
  },
  {
    slug: "excessive-thirst",
    name: "Excessive thirst",
    icon: "💧",
    colorHex: "#22c0d4",
    shortDescription: "Feeling thirsty often or needing to urinate more",
    clinicalExplanation:
      "Feeling very thirsty and passing urine more often, especially at night, can be early signs of raised blood sugar. Blood tests can measure HbA1c, which shows your average blood sugar over 2 to 3 months, and check kidney function.",
    recommendedTests: [
      {
        name: "Diabetes check (HbA1c)",
        why: "Shows average blood sugar over the past two to three months",
        keyBiomarkers: ["HbA1c"],
        searchQuery: "hba1c",
      },
      {
        name: "Diabetes profile",
        why: "A broader look at blood sugar control",
        keyBiomarkers: ["HbA1c", "Glucose", "Insulin"],
        searchQuery: "diabetes",
      },
      {
        name: "Kidney function",
        why: "Checks how well your kidneys filter the blood",
        keyBiomarkers: ["eGFR", "Creatinine", "Urea"],
        searchQuery: "kidney",
      },
    ],
    whenToSeeGP:
      "See your GP promptly if thirst comes with weight loss, tiredness or blurred vision. Seek urgent help (NHS 111 or 999) if you feel very unwell, are vomiting or have fruity-smelling breath.",
  },
];
