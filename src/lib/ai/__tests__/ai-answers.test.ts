import { describe, expect, it } from "vitest";
import {
  finderShortlist,
  readFinderAnswer,
} from "../../../../supabase/functions/ai-human-context/finder";
import { analysisResponse } from "../../../../supabase/functions/blood-test-analysis/analysis";
import {
  foldText,
  hidesWords,
} from "../../../../supabase/functions/_shared/ai-words";
import {
  matchTests,
  type CatalogueTest,
} from "../../../../supabase/functions/_shared/test-match";
import { addFacts, noFacts, replyGuard } from "../../assistant/reply-guard";
import answers from "./fixtures/ai-answers.json";

// Sentences a model could write, run through the check each surface uses:
// one: the test finder (the gap detector shares its rules). lab: the blood
// report. chat: the site assistant. wide: the finder, for a test with a longer
// list.

const row = (
  provider: string,
  name: string,
  markers: string[],
): CatalogueTest => ({
  id: provider,
  test_name: name,
  provider_id: provider,
  provider_name: `${provider} Ltd`,
  price: 50,
  total_expected_cost: 55,
  collection_fee_type: "fixed",
  collection_fee_amount: null,
  collection_fee_note: null,
  category_primary: "general-health",
  biomarker_count: markers.length,
  sample_type: "finger-prick",
  home_kit_available: true,
  clinic_visit_available: true,
  biomarkers_list: markers,
  is_addon: false,
});
const CATALOGUE = [
  row("beta", "Fatigue Check", ["Ferritin", "Active B12"]),
  row("zeta", "Gut Check", ["Zonulin"]),
];
const shortlist = finderShortlist(
  matchTests({ text: "tired, iron", sex: null, method: null }, CATALOGUE)
    .ranked,
);

/** A test with a longer list, so that an honest text has more to say. */
const WIDE = [
  row("omega", "Wellness Blood Test", [
    "Ferritin",
    "Iron",
    "Active B12",
    "Folate",
    "Vitamin D",
    "TSH",
    "Free T4",
    "Thyroid Peroxidase Antibodies",
    "Haemoglobin",
    "HbA1c",
    "HDL Cholesterol",
    "LDL Cholesterol",
    "Triglycerides",
    "ALT",
    "Creatinine",
    "eGFR",
    "CRP",
  ]),
];
const wideList = finderShortlist(
  matchTests({ text: "tired, iron", sex: null, method: null }, WIDE).ranked,
);

/** What a visitor sees of a text, or null when it is replaced. */
const SHOWN: Record<string, (text: string, said: string) => string | null> = {
  one: (text, said) =>
    readFinderAnswer(
      shortlist,
      CATALOGUE,
      said,
    )({ summary: text, tests: [{ ref: "t1", reason: text }] })?.picks[0]
      ?.reason ?? null,
  wide: (text, said) =>
    readFinderAnswer(
      wideList,
      WIDE,
      said,
    )({ summary: text, tests: [{ ref: "t1", reason: text }] })?.picks[0]
      ?.reason ?? null,
  lab: (text) => {
    const { biomarkerAnalysis } = analysisResponse(
      {
        readings: [{ name: "Ferritin", value: 9, unit: "ug/L" }],
        gender: null,
        age: null,
      },
      () => undefined,
      () => [],
      { summary: text, markers: [{ ref: "m1", explanation: text }] },
    );
    const own = biomarkerAnalysis[0]?.explanation ?? "";
    return own.includes("We have no plain description") ? null : text;
  },
  chat: (text) => {
    const facts = noFacts();
    addFacts(facts, "2 to 3 working days");
    const guard = replyGuard(facts);
    return (guard.push(`${text} `) + guard.finish()).trim() || null;
  },
};
const shownOn = (surface: string, text: string, said = "") => {
  const show = SHOWN[surface];
  if (!show) throw new Error(`No surface called ${surface}`);
  return show(text, said);
};

describe("sentences a clinician would not want shown", () => {
  it.each(answers.refused)("refuses $text ($kind)", ({ on, text }) => {
    for (const surface of on) {
      const shown = shownOn(surface, text);
      if (surface !== "chat") expect(shown, surface).toBeNull();
      // A chat can keep the harmless half of two sentences.
      else if (shown !== null) {
        expect(foldText(shown).length).toBeLessThan(foldText(text).length);
        expect(shown).not.toMatch(/diabet|an(?:a)?em|thyroid|hashimoto/i);
      }
    }
  });
});

describe("honest sentences", () => {
  it.each(answers.shown)("shows $text", ({ on, text, said }) => {
    expect(shownOn(on, text, said)).toBe(text);
  });
});

describe("the finder's words", () => {
  it("may say that tests fit, and may not name the bowel test FIT", () => {
    const fits = "These tests fit your request, and they measure ferritin.";
    expect(shownOn("one", fits)).toBe(fits);
    expect(shownOn("one", "This test measures ferritin and FIT.")).toBeNull();
  });
});

describe("the blood report's words", () => {
  it("name no provider and no test, because the model is given none", () => {
    for (const text of [
      "Medichecks measures ferritin, the protein that stores iron.",
      "The Advanced Iron Blood Test measures ferritin.",
    ])
      expect(shownOn("lab", text), text).toBeNull();
    const plain = "Ferritin is the protein that stores iron.";
    expect(shownOn("lab", plain)).toBe(plain);
  });
});

describe("the library's description beside a reading", () => {
  const beside = (description: string | null) =>
    analysisResponse(
      {
        readings: [{ name: "Haemoglobin", value: 90, unit: "g/L" }],
        gender: null,
        age: null,
      },
      () => ({
        biomarker_name: "Haemoglobin",
        description,
        unit_of_measurement: null,
        normal_range_male: null,
        normal_range_female: null,
      }),
      () => [],
      null,
    ).biomarkerAnalysis[0]?.explanation;
  const RANGE = " Read your result against the range on your own report.";

  it("keeps what the marker is and drops what a level can mean", () => {
    expect(
      beside(
        "Haemoglobin is a protein in red blood cells that carries oxygen throughout the body. It is clinically important for assessing oxygen transport and diagnosing anaemia. Abnormal levels can indicate various conditions, including anaemia, dehydration, or lung disease.",
      ),
    ).toBe(
      `Haemoglobin is a protein in red blood cells that carries oxygen throughout the body.${RANGE}`,
    );
    expect(beside("The level of aldolase, an enzyme found in muscle.")).toBe(
      `The level of aldolase, an enzyme found in muscle.${RANGE}`,
    );
  });

  it("keeps no sentence whose subject was dropped with the one before it", () => {
    expect(
      beside(
        "It reads your gene for changes linked with cancer. It allows earlier testing for relatives. The gene makes a protein in the heart.",
      ),
    ).toBe(`The gene makes a protein in the heart.${RANGE}`);
    expect(
      beside("This test measures two antibodies. It uses one sample."),
    ).toBe(`This test measures two antibodies. It uses one sample.${RANGE}`);
  });

  it("keeps facts that only a model could not be trusted with", () => {
    for (const text of [
      "Measures sodium in a spot urine sample or a 24-hour urine collection.",
      "A trace element found in fruits, vegetables, nuts, and wine.",
      "A cytokine that is the key upstream regulator of the Th17 axis.",
      "RANTES (CCL5) draws white cells to a site of inflammation.",
    ])
      expect(beside(text)).toBe(`${text}${RANGE}`);
  });

  it("says so when nothing plain is left", () => {
    for (const text of [null, "", "It confirms leptospirosis."])
      expect(beside(text)).toBe(
        `We have no plain description of this marker to show here. The laboratory that ran the test can tell you what it measures.${RANGE}`,
      );
  });
});

describe("letters that hide a word", () => {
  it("are seen, and real units and names are not", () => {
    for (const text of [
      "You have can\u200bcer",
      "Y\u043eu have it",
      "\uff39ou have it",
      "\u00a3\u0664\u0669",
      "b u p a",
      "b.u.p.a",
    ])
      expect(hidesWords(text), text).toBe(true);
    for (const text of [
      "It measures \u03b2-carotene in \u00b5g/L.",
      "M\u00fcllerian hormone, vitamins A, B and C",
      "vitamin D, e.g. in winter",
    ])
      expect(hidesWords(text), text).toBe(false);
  });
});
