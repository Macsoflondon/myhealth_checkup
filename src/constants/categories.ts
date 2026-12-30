const CATEGORY_SEARCH_TERMS: Record<string, string[]> = {
  "Blood Tests": [
    "blood",
    "full blood count",
    "fbc",
    "biochemistry",
    "blood panel",
  ],
  "Hormone Tests": [
    "hormone",
    "hormonal",
    "testosterone",
    "estrogen",
    "progesterone",
    "cortisol",
  ],
  "Thyroid Tests": [
    "thyroid",
    "tsh",
    "t3",
    "t4",
    "thyroglobulin",
    "thyroid antibodies",
  ],
  "Vitamin & Mineral Tests": [
    "vitamin",
    "mineral",
    "b12",
    "d3",
    "folate",
    "iron",
    "zinc",
    "magnesium",
    "nutrient",
  ],
  "Diabetes Testing": [
    "diabetes",
    "diabetic",
    "glucose",
    "hba1c",
    "insulin",
    "blood sugar",
  ],
  "Heart Health": [
    "heart",
    "cardiac",
    "cardiovascular",
    "cholesterol",
    "lipid",
    "triglycerides",
    "hdl",
    "ldl",
  ],
  "Liver Health": [
    "liver",
    "hepatic",
    "alt",
    "ast",
    "bilirubin",
    "liver function",
  ],
  "Kidney Health": [
    "kidney",
    "renal",
    "creatinine",
    "urea",
    "kidney function",
    "egfr",
  ],
  "Fertility Testing": [
    "fertility",
    "reproductive",
    "sperm",
    "ovarian",
    "amh",
    "fsh",
    "lh",
  ],
  "General Health": [
    "general",
    "comprehensive",
    "health check",
    "wellness",
    "screening",
  ],
  "Allergy Testing": [
    "allergy",
    "allergic",
    "intolerance",
    "food sensitivity",
    "ige",
  ],
  "Cancer Screening": [
    "cancer",
    "screening",
    "tumour",
    "psa",
    "cea",
    "ca125",
    "oncology",
  ],
};

/**
 * Maps URL slugs to the actual category values stored in the provider_tests table.
 * Multiple DB values may map to a single slug (e.g. "Hormones" and "Hormone Tests" → "hormones").
 */
export const SLUG_TO_DB_CATEGORIES: Record<string, string[]> = {
  hormones: ["Hormones", "Hormone Tests", "Hormone", "Reproductive Hormones"],
  thyroid: ["Thyroid", "Thyroid Tests"],
  vitamins: ["Vitamins & Minerals", "Vitamin & Mineral Tests", "Vitamins"],
  diabetes: ["Diabetes", "Diabetes Testing"],
  "heart-health": ["Heart Health", "Cardiovascular Health"],
  liver: ["Liver Function", "Liver Health"],
  "liver-health": ["Liver Function", "Liver Health"],
  "kidney-health": ["Kidney Function", "Kidney Health"],
  "cancer-screening": ["Cancer Screening"],
  fertility: ["Fertility", "Fertility Testing"],
  "general-health": ["General Health", "Health Screening", "Wellness"],
  "allergy-testing": ["Allergy", "Allergy Testing", "Allergy & Sensitivity"],
  "sports-performance-tests": ["Sports Performance", "Sports & Fitness"],
  "mens-health": ["Men's Health", "Mens Health"],
  "womens-health": ["Women's Health", "Womens Health"],
  "sexual-health": ["Sexual Health"],
  "weight-loss-tests": ["Weight Management"],
  "longevity-tests": ["General Health", "Health Screening", "Wellness"],
  "blood-tests": ["Haematology", "Blood Count"],
  "iron-tests": ["Iron Status", "Iron & Anaemia"],
  "energy-tests": ["Fatigue", "Fatigue & Energy"],
  "immunity-tests": ["Immunology"],
  "infection-tests": ["Sexual Health"],
  "gut-health": ["Gut Health", "Digestive Health"],
  gut: ["Gut Health", "Digestive Health"],
  "genetic-testing": ["Genetic Testing", "Genetics"],
  inflammation: ["Inflammation"],
};

/**
 * Maps the category in an address (/compare?category=, /tests/$category) to the
 * canonical_category values it lists. Every value is a slug in the
 * category_pages table; a guard test holds the two together.
 */
export const SLUG_TO_CANONICAL_CATEGORIES: Record<string, string[]> = {
  hormones: ["hormones"],
  thyroid: ["thyroid"],
  "thyroid-tests": ["thyroid"],
  vitamins: ["vitamins"],
  diabetes: ["diabetes"],
  heart: ["heart"],
  "heart-health": ["heart"],
  "cancer-screening": ["cancer-screening"],
  fertility: ["fertility"],
  "general-health": ["general-health"],
  wellness: ["general-health"],
  "allergy-testing": ["allergy-testing"],
  "sports-performance": ["sports-performance"],
  "sports-performance-tests": ["sports-performance"],
  "mens-health": ["mens-health"],
  "womens-health": ["womens-health"],
  "sexual-health": ["sexual-health"],
  "gut-health": ["gut"],
  gut: ["gut"],
  "genetic-testing": ["genetic-testing"],
  "longevity-tests": ["general-health"],
  "weight-loss-tests": ["general-health"],
  liver: ["liver"],
  "liver-health": ["liver"],
  kidney: ["kidney-health"],
  "kidney-health": ["kidney-health"],
  "blood-tests": ["general-health"],
};

/**
 * Hormone panels held on the men's, women's and sports pages. Someone on the
 * hormone page expects them too, so it lists them beside its own tests.
 */
const HORMONE_PANEL_PAGES = [
  "mens-health",
  "womens-health",
  "sports-performance",
];
const HORMONE_PANEL_NAMES = [
  "hormone",
  "testosterone",
  "menopaus",
  "hrt",
  "trt",
  "pcos",
  "polycystic",
];

/**
 * Sub-category slugs that aren't a clean 1:1 with canonical_category.
 * Narrow results by test_name pattern, optionally scoped to one or more
 * canonical categories. Used by buildCategoryQuery to support nav items
 * like "Menopause tests", "Female hormone tests" etc.
 */
export interface SlugNameFilter {
  canonicals?: string[];
  /** Found anywhere in the test's name. */
  includeNames: string[];
  /** Found where a word starts, see excludedNamePattern. */
  excludeNames?: string[];
}

/**
 * Postgres pattern for a name to leave out. It counts from the start of a word,
 * because "Female" contains "male": the female addresses hid every test named
 * "Female Hormone" or "Female Fertility" when any match counted.
 */
export const excludedNamePattern = (name: string): string =>
  `\\m${name.replace(/[^a-z0-9 ]/gi, " ").trim()}`;

const FEMALE_HORMONES: SlugNameFilter = {
  canonicals: ["womens-health", "hormones", "fertility"],
  includeNames: [
    "female hormone",
    "women",
    "oestrogen",
    "estrogen",
    "estradiol",
    "progesterone",
    "fsh",
    "lh",
  ],
  excludeNames: ["male"],
};

const FEMALE_FERTILITY: SlugNameFilter = {
  canonicals: ["fertility", "womens-health"],
  includeNames: [
    "female fertility",
    "amh",
    "müllerian",
    "mullerian",
    "ovarian reserve",
    "progesterone",
    "day 3 fertility",
    "female hormone and fertility",
    "fertility hormones",
    "fertility profile",
  ],
  excludeNames: ["male", "sperm"],
};

export const SLUG_TO_NAME_FILTER: Record<string, SlugNameFilter> = {
  menopause: {
    canonicals: ["womens-health", "hormones"],
    includeNames: ["menopause", "perimenopause", "hrt"],
  },
  "menopause-tests": {
    canonicals: ["womens-health", "hormones"],
    includeNames: ["menopause", "perimenopause", "hrt"],
  },
  "female-hormones": FEMALE_HORMONES,
  "female-hormone-tests": FEMALE_HORMONES,
  "female-fertility": FEMALE_FERTILITY,
  "female-fertility-tests": FEMALE_FERTILITY,
  pcos: {
    canonicals: ["womens-health", "hormones"],
    includeNames: ["pcos", "polycystic"],
  },
  "male-hormones": {
    canonicals: ["mens-health", "hormones"],
    includeNames: ["male hormone", "testosterone"],
    excludeNames: ["female"],
  },
  "male-fertility": {
    canonicals: ["fertility", "mens-health"],
    includeNames: [
      "male fertility",
      "male hormone and fertility",
      "fertility profile - male",
      "sperm",
    ],
    excludeNames: ["female"],
  },
  testosterone: {
    canonicals: ["hormones", "mens-health"],
    includeNames: ["testosterone"],
  },
  prostate: {
    canonicals: ["mens-health", "cancer-screening"],
    includeNames: ["prostate", "psa"],
  },
  amh: {
    canonicals: ["fertility", "womens-health"],
    includeNames: ["amh", "müllerian", "mullerian", "ovarian reserve"],
  },
};

/**
 * A canonical_category as unified_provider_tests.category_primary spells it.
 * The view renames one page: gut.
 */
export const viewCategory = (canonical: string): string =>
  canonical === "gut" ? "gut-health" : canonical;

export function getNameFilterForSlug(slug: string): SlugNameFilter | undefined {
  return SLUG_TO_NAME_FILTER[slug.toLowerCase()];
}

function getCanonicalCategoriesForSlug(slug: string): string[] | undefined {
  return SLUG_TO_CANONICAL_CATEGORIES[slug.toLowerCase()];
}

/**
 * PostgREST filter for the listed tests a category address shows, or null when
 * the slug has no category of its own.
 */
export function categoryListingFilter(slug: string): string | null {
  const canonicals = getCanonicalCategoriesForSlug(slug);
  if (!canonicals) return null;
  const own = `canonical_category.in.(${canonicals.join(",")})`;
  if (!canonicals.includes("hormones")) return own;
  const names = HORMONE_PANEL_NAMES.map((n) => `test_name.ilike.%${n}%`);
  return `${own},and(canonical_category.in.(${HORMONE_PANEL_PAGES.join(",")}),or(${names.join(",")}))`;
}

export function getCategorySearchTerms(category: string): string[] {
  return CATEGORY_SEARCH_TERMS[category] || [category.toLowerCase()];
}

// Compare categories with full details - merged from src/data/compare/categories.ts

// Category mapping helper function
