/**
 * Hand-typed biomarker lists and result times, checked against lolahealth.com
 * on 04/10/2026 and out of date since. Only this switched-off function reads
 * them. No live sync may (src/lib/ci/__tests__/no-typed-sync-facts.test.ts).
 */

const FBC_CORE = [
  "Basophils",
  "Eosinophils",
  "Haematocrit",
  "Haemoglobin",
  "Lymphocytes",
  "MCHC",
  "Mean Corpuscular Haemoglobin (MCH)",
  "Mean Cell Volume",
  "Mean Platelet Volume (MPV)",
  "Monocytes",
  "Neutrophils",
  "Platelets",
  "Red Blood Cell Count",
  "Red Cell Distribution",
  "White Blood Cells",
] as const;

const LIPIDS = [
  "Cholesterol",
  "HDL Cholesterol",
  "HDL Cholesterol %",
  "Cholesterol:HDL Ratio",
  "LDL Cholesterol",
  "Non-HDL Cholesterol",
  "Triglycerides",
] as const;

const THYROID = ["Free T3", "Free T4", "Thyroid-Stimulating Hormone"] as const;

export const LOLA_PANEL_BIOMARKERS: Readonly<
  Record<string, readonly string[]>
> = {
  // Lola's page title says 56 but its marker list names 55. We show the 55
  // it names and do not invent a 56th.
  "Vital Check 56": [
    "Albumin",
    "Ferritin",
    "Globulin",
    "Calcium",
    "Adjusted Calcium",
    ...LIPIDS,
    "HbA1c",
    ...FBC_CORE,
    "C-Reactive Protein (CRP)",
    "Uric Acid",
    "Creatinine",
    "eGFR",
    "Urea",
    "Alanine Aminotransferase (ALT)",
    "Alkaline Phosphatase",
    "Total Bilirubin",
    "Total Protein",
    "Creatine Kinase (CK)",
    "Follicle-Stimulating Hormone",
    "Luteinising Hormone",
    "Prolactin",
    "Oestradiol",
    "Total Testosterone",
    "Free Androgen Index (FAI)",
    "Free Testosterone",
    "SHBG",
    "Cortisol",
    ...THYROID,
    "Active (bioavailable) Vitamin B12",
    "Magnesium",
    "Folate (Vitamin B9)",
    "Vitamin D (25-OH)",
    "Gamma GT",
  ],
  "Female Hormones Clarity 31": [
    "Albumin",
    "Ferritin",
    "Calcium",
    "Adjusted Calcium",
    ...LIPIDS,
    "HbA1c",
    "High-Sensitivity CRP",
    "Follicle-Stimulating Hormone",
    "Luteinising Hormone",
    "Prolactin",
    "Progesterone",
    "DHEA-Sulphate",
    "Oestradiol",
    "Total Testosterone",
    "Free Androgen Index (FAI)",
    "Free Testosterone",
    "SHBG",
    "Cortisol",
    ...THYROID,
    "Active (bioavailable) Vitamin B12",
    "Magnesium",
    "Folate (Vitamin B9)",
    "Vitamin D (25-OH)",
  ],
  "Female Active Boost 39": [
    "Ferritin",
    "Total Iron-Binding Capacity",
    "Transferrin",
    "Transferrin Saturation",
    "Calcium",
    "Adjusted Calcium",
    ...FBC_CORE,
    "C-Reactive Protein (CRP)",
    "Creatine Kinase (CK)",
    "Follicle-Stimulating Hormone",
    "Luteinising Hormone",
    "Prolactin",
    "Progesterone",
    "Oestradiol",
    "Total Testosterone",
    "Free Androgen Index (FAI)",
    "Free Testosterone",
    "SHBG",
    "Cortisol",
    ...THYROID,
    "Active (bioavailable) Vitamin B12",
    "Magnesium",
    "Vitamin D (25-OH)",
  ],
  "Male Hormones Clarity 14": [
    "Albumin",
    "Ferritin",
    "Follicle-Stimulating Hormone",
    "Luteinising Hormone",
    "Prolactin",
    "DHEA-Sulphate",
    "Total Testosterone",
    "Free Testosterone",
    "SHBG",
    "Cortisol",
    ...THYROID,
    "Magnesium",
  ],
  "Core Health 45": [
    "Albumin",
    "Ferritin",
    "Globulin",
    "Calcium",
    "Adjusted Calcium",
    ...LIPIDS,
    "HbA1c",
    ...FBC_CORE,
    "C-Reactive Protein (CRP)",
    "Uric Acid",
    "Creatinine",
    "eGFR",
    "Urea",
    "Alkaline Phosphatase",
    "Alanine Aminotransferase (ALT)",
    "Total Bilirubin",
    "Total Protein",
    "Oestradiol",
    "Total Testosterone",
    "Free Androgen Index (FAI)",
    "Free Testosterone",
    "Active (bioavailable) Vitamin B12",
    "Magnesium",
    "Vitamin D (25-OH)",
    "Gamma GT",
  ],
  // Lola's page lists 18 markers; the stored list was missing pH.
  Urinalysis: [
    "pH",
    "Glucose (Urine)",
    "Ketones (Urine)",
    "Blood (Haematuria)",
    "Urobilinogen",
    "Nitrite",
    "Specific Gravity",
    "Colour",
    "Appearance",
    "Epithelial Cells",
    "Casts",
    "Crystals",
    "Bacteria",
    "Chromium",
    "Copper",
    "Mercury",
    "White Blood Cells (Urine)",
    "Red Blood Cells (Urine)",
  ],
};

export const LOLA_DEFAULT_TURNAROUND = "2 working days";

export interface LolaTurnaroundRule {
  /** "prefix": name starts with value; "exact": whole name. Case-insensitive. */
  match: "prefix" | "exact";
  value: string;
  text: string;
}

/** First match wins. Anything unmatched gets LOLA_DEFAULT_TURNAROUND. */
export const LOLA_TURNAROUND_RULES: readonly LolaTurnaroundRule[] = [
  { match: "prefix", value: "Urinalysis", text: "24-48 hours" },
  // Covers TruAge, TruHealth and TruAge + TruHealth.
  { match: "prefix", value: "TruAge", text: "3-4 weeks" },
  { match: "prefix", value: "TruHealth", text: "3-4 weeks" },
  { match: "prefix", value: "GutID", text: "3-4 weeks" },
  // Both sickle cell add-on pages state a longer processing time.
  { match: "exact", value: "Sickle Cell Anemia", text: "35 working days" },
  {
    match: "exact",
    value: "Sickle Cell Hemoglobin Electrophoresis",
    text: "5 working days",
  },
  // The site owner confirmed Peak Insights 70 results take 2 to 3 working
  // days (Lola's FAQ says 4). Core Health 45 uses the default.
  { match: "exact", value: "Peak Insights 70", text: "2-3 working days" },
];

const ruleMatches = (rule: LolaTurnaroundRule, name: string): boolean => {
  const n = name.trim().toLowerCase();
  const v = rule.value.toLowerCase();
  return rule.match === "exact" ? n === v : n.startsWith(v);
};

export function lolaTurnaround(testName: string): string {
  const rule = LOLA_TURNAROUND_RULES.find((r) => ruleMatches(r, testName));
  return rule ? rule.text : LOLA_DEFAULT_TURNAROUND;
}

export function lolaPanelBiomarkers(testName: string): string[] | null {
  const list = LOLA_PANEL_BIOMARKERS[testName.trim()];
  return list ? [...list] : null;
}
