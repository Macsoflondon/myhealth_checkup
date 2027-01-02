// The stated rules behind the hidden gap detector. No AI here.
//
//   1. NHS checks: the free checks offered at the person's age and sex.
//   2. Areas: what private tests can look at, and whether a usual health
//      check covers it. A "gap" is an area a usual check leaves out, or one
//      it covers when the last check was a year or more ago.
//   3. Order: areas that match the person's own words, then areas a check is
//      due for, then areas often left out, then areas a recent check covers.
//   4. Tests: the shared matching rules over every listed provider.
//
// Nobody can know from an age and a sex what someone has had checked, so the
// tool says what is usual and never scores the person.
import {
  matchTests,
  onePerProvider,
  topicsIn,
  type CatalogueTest,
  type MatchedTest,
  type MarkerId,
  type Sex,
} from "../_shared/test-match.ts";
import type { GapProfile } from "./validate.ts";

export interface NhsCheck {
  name: string;
  detail: string;
}

const sexOf = ({ gender }: GapProfile): Sex | null =>
  gender === "other" ? null : gender;

/** "Dad has diabetes" and "diabetes risk" are not the person's own diabetes. */
const NOT_THEIR_OWN =
  /\b(?:risk|family|parents?|mum|mother|dad|father|brother|sister|gran\w*|aunt|uncle|no|not)\b/i;

/**
 * Free checks offered at this age and sex. Ages: GOV.UK population screening
 * timeline, January 2026, and the NHS pages on the NHS Health Check and the
 * PSA test, all read 29/12/2026. They are for England.
 */
export function nhsChecks(profile: GapProfile): NhsCheck[] {
  const { age } = profile;
  const sex = sexOf(profile);
  const between = (from: number, to: number) => age >= from && age <= to;
  const checks: [boolean, string, string][] = [
    [
      between(40, 74),
      "NHS Health Check",
      "Offered every 5 years from age 40 to 74, unless you take statins or already have a condition such as diabetes or heart disease. It looks at your risk of heart disease, stroke, diabetes and kidney disease.",
    ],
    [
      sex !== "male" && between(25, 64),
      "Cervical screening",
      "Offered every 5 years from age 25 to 64 to women and anyone with a cervix.",
    ],
    [
      sex !== "male" && between(50, 70),
      "Breast screening",
      "Offered to women every 3 years from age 50 up to their 71st birthday.",
    ],
    [
      between(50, 74),
      "Bowel cancer screening",
      "A home kit, offered every 2 years from age 50 to 74.",
    ],
    [
      between(55, 74),
      "Lung cancer screening",
      "For people aged 55 to 74 who smoke or used to smoke. It does not reach every part of England yet.",
    ],
    [
      sex !== "female" && age >= 64,
      "Abdominal aortic aneurysm screening",
      "An ultrasound scan of the main blood vessel in the tummy, offered to men in the year they turn 65. Men over 65 can ask for it.",
    ],
    [
      sex !== "female" && age >= 50,
      "Prostate checks",
      "Men and anyone with a prostate can ask a GP about a PSA test. The GP explains the benefits and risks first.",
    ],
    [
      /\bdiabet/i.test(profile.conditions) &&
        !NOT_THEIR_OWN.test(profile.conditions),
      "Diabetic eye screening",
      "Offered every 1 or 2 years to people with diabetes.",
    ],
  ];
  return checks.flatMap(([offered, name, detail]) =>
    offered ? [{ name, detail }] : [],
  );
}

/**
 * recent: a usual check covers it and the last one was within a year.
 * due: a usual check covers it and the last one was longer ago, or unknown.
 * extra: a usual check often leaves it out.
 */
export type AreaStatus = "recent" | "due" | "extra";

interface AreaRule {
  id: string;
  name: string;
  /** What tests in this area measure, in plain words. */
  about: string;
  /** Words that find its tests through the shared matching rules. */
  look: string;
  /** Matching topics that mean the person asked about this area. */
  topics: readonly string[];
  /** An NHS Health Check looks at it, so a usual check does too. */
  usual?: boolean;
  applies?: (profile: GapProfile) => boolean;
}

const AREAS: readonly AreaRule[] = [
  {
    id: "heart",
    name: "Heart and cholesterol",
    about:
      "These tests measure cholesterol and other blood fats, which are one part of heart health.",
    look: "heart cholesterol",
    topics: ["heart"],
    usual: true,
  },
  {
    id: "blood-sugar",
    name: "Blood sugar",
    about:
      "These tests measure HbA1c, your average blood sugar over the last two to three months.",
    look: "blood sugar diabetes",
    topics: ["blood_sugar", "weight", "glp1"],
    usual: true,
  },
  {
    id: "kidneys",
    name: "Kidneys",
    about:
      "These tests measure creatinine and eGFR, which show how well your kidneys filter your blood.",
    look: "kidneys",
    topics: ["kidney"],
    usual: true,
  },
  {
    id: "liver",
    name: "Liver",
    about:
      "These tests measure enzymes and proteins that show how your liver is working.",
    look: "liver",
    topics: ["liver"],
  },
  {
    id: "thyroid",
    name: "Thyroid",
    about:
      "These tests measure TSH and thyroid hormones, which affect how fast your body uses energy.",
    look: "thyroid",
    topics: ["thyroid", "energy", "hair_loss", "weight"],
  },
  {
    id: "iron",
    name: "Iron and blood count",
    about:
      "These tests measure ferritin, which shows your iron stores, and the red cells that carry oxygen.",
    look: "iron anaemia",
    topics: ["iron", "energy", "plant_diet", "hair_loss", "after_baby"],
  },
  {
    id: "vitamins",
    name: "Vitamins",
    about: "These tests measure vitamin D, vitamin B12 and folate.",
    look: "vitamins",
    topics: ["vitamins", "plant_diet", "energy", "skin", "after_baby"],
  },
  {
    id: "menopause",
    name: "Hormones around the menopause",
    about:
      "These tests measure FSH and oestradiol, two hormones that change around the menopause.",
    look: "menopause",
    topics: ["menopause", "female_hormones"],
    applies: ({ gender, age }) => gender === "female" && age >= 45,
  },
  {
    id: "hormones",
    name: "Hormones",
    about:
      "These tests measure sex hormones, such as testosterone, oestradiol, LH and FSH.",
    look: "hormones",
    topics: [
      "male_hormones",
      "female_hormones",
      "trt",
      "erections",
      "pcos",
      "female_fertility",
      "male_fertility",
    ],
    applies: ({ gender, age }) => gender !== "female" || age < 45,
  },
  {
    id: "bones",
    name: "Bones",
    about:
      "These tests measure vitamin D and calcium, which your bones need to stay strong.",
    look: "bones",
    topics: ["bones"],
  },
  {
    id: "bowel",
    name: "Bowel",
    about: "These tests look for hidden blood in a stool sample.",
    look: "bowel",
    topics: ["bowel", "cancer", "digestion"],
  },
  {
    id: "prostate",
    name: "Prostate",
    about: "These tests measure PSA, a protein made by the prostate.",
    look: "prostate",
    topics: ["prostate"],
    applies: ({ gender }) => gender === "male",
  },
  {
    id: "joints",
    name: "Inflammation and joints",
    about:
      "These tests measure CRP, which rises with inflammation, and antibodies linked to joint problems.",
    look: "joints inflammation",
    topics: ["joints"],
  },
  {
    id: "sexual-health",
    name: "Sexual health",
    about: "These tests look for infections that can be passed on during sex.",
    look: "sexual health",
    topics: ["sexual_health"],
  },
  {
    id: "stress",
    name: "Stress and sleep",
    about:
      "These tests measure cortisol, a hormone that rises and falls through the day.",
    look: "stress",
    topics: ["stress"],
  },
  {
    id: "training",
    name: "Training and recovery",
    about:
      "These tests measure markers that change with hard exercise, such as creatine kinase and ferritin.",
    look: "fitness training",
    topics: ["fitness"],
    applies: ({ lifestyle }) =>
      lifestyle === "active" || lifestyle === "very-active",
  },
];

export interface Area {
  id: string;
  name: string;
  about: string;
  status: AreaStatus;
  /** True when the person's own words mention it. */
  asked: boolean;
  /** The best tests, at most one from each provider, best first. */
  matches: MatchedTest[];
  /** Markers linked to the area. */
  markers: MarkerId[];
}

const MATCHES_PER_AREA = 4;

/** Every area that applies to the person, in the stated order. */
export function gapAreas(
  profile: GapProfile,
  tests: readonly CatalogueTest[],
): Area[] {
  const sex = sexOf(profile);
  const asked = new Set(topicsIn(profile.conditions, sex));
  const recent = profile.checkupYears === 0;
  const areas = AREAS.filter((rule) => rule.applies?.(profile) ?? true).map(
    (rule): Area => {
      const { ranked, markers } = matchTests(
        { text: rule.look, sex, method: null },
        tests,
      );
      return {
        id: rule.id,
        name: rule.name,
        about: rule.about,
        status: rule.usual ? (recent ? "recent" : "due") : "extra",
        asked: rule.topics.some((topic) => asked.has(topic)),
        matches: onePerProvider(ranked, MATCHES_PER_AREA),
        markers,
      };
    },
  );
  const rank = { due: 0, extra: 1, recent: 2 };
  return areas
    .map((area, index) => ({ area, index }))
    .sort(
      (a, b) =>
        Number(b.area.asked) - Number(a.area.asked) ||
        rank[a.area.status] - rank[b.area.status] ||
        a.index - b.index,
    )
    .map(({ area }) => area);
}
