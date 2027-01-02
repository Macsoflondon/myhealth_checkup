import { formatFeeAmount } from "@/lib/comparisonFormat";
import type { GroupSpec, PriceTables } from "@/services/blood-tests-hub";

/**
 * The two guides that talk about prices. Every figure they show, in a table, an
 * answer or the page's FAQ data, is read from the listing. Until 31/12/2026
 * both typed theirs, most of them wrong, one for a provider we do not list.
 */

/** Which tests the ferritin guide compares, by the hub's own rules. */
export const FERRITIN_GROUPS: readonly GroupSpec[] = [
  {
    key: "ferritin",
    title: "Ferritin on its own",
    rule: "Tests of one biomarker, ferritin.",
    links: [{ to: "/tests/vitamins", label: "all vitamin and mineral tests" }],
    fragments: ["ferritin"],
    match: /\bferritin\b/i,
    maxBiomarkers: 1,
  },
  {
    key: "iron-panel",
    title: "Iron panels",
    rule: "Iron tests of four to six biomarkers. Open a test to see its list.",
    links: [
      {
        to: "/test/iron-profile",
        label: "tests that measure iron and ferritin",
      },
    ],
    fragments: ["iron"],
    match: /\biron\b/i,
    // A test for inherited iron overload costs more and answers another question.
    exclude: /overload|haemochromatosis/i,
    minBiomarkers: 4,
    maxBiomarkers: 6,
  },
];

export interface GuideFaq {
  q: string;
  a: string;
}

/** The amount, the provider and the route of a table's first row. Null: no row. */
function lowest(tables: PriceTables | null, key: string): string | null {
  const row = tables?.groups.find((group) => group.key === key)?.rows[0];
  if (!row) return null;
  return `${row.isFrom ? "from " : ""}${formatFeeAmount(row.total)} from ${row.provider} (${row.collection.toLowerCase()})`;
}

const sentences = (...parts: (string | null)[]) =>
  parts.filter(Boolean).join(" ");

const HORMONE_NOTE =
  "The price depends on how many hormones the test measures and how you give your sample.";

/** The questions on the cost guide and in its FAQ data. */
export function costGuideFaqs(tables: PriceTables | null): GuideFaq[] {
  const each = (tables?.groups ?? []).flatMap((group) => {
    const price = lowest(tables, group.key);
    return price ? [`${group.title}: ${price}.`] : [];
  });
  const thyroid = lowest(tables, "thyroid");
  const testosterone = lowest(tables, "testosterone");
  return [
    {
      q: "How much does a private blood test cost in the UK?",
      a:
        each.length > 0
          ? `The lowest prices we list for each kind of test are below. Each covers taking the sample. ${each.join(" ")}`
          : "The price depends on the biomarkers, how you give your sample and whether a clinician reviews the results. Our compare page lists each test with its price.",
    },
    {
      q: "How much is a private blood test in the UK for hormones?",
      a: sentences(
        HORMONE_NOTE,
        thyroid && `Our lowest thyroid price is ${thyroid}.`,
        testosterone && `Our lowest testosterone price is ${testosterone}.`,
      ),
    },
    {
      q: "Why do private blood test prices vary so much?",
      a: "Providers charge for the biomarkers they measure, the way they take your sample and any review by a clinician. Compare tests that cover the same things.",
    },
    {
      q: "Are cheaper private blood tests less accurate?",
      a: "A low price can mean a test of fewer biomarkers. To judge the laboratory, look for a UKAS badge on the test. It shows where we hold the register reference for the laboratory.",
    },
    {
      q: "Can I claim a private blood test on health insurance?",
      a: "Ask your insurer before you book. Policies differ on tests you order yourself.",
    },
    {
      q: "Is a home finger-prick test the same as a clinic blood draw?",
      a: "Both give a laboratory a blood sample. A finger-prick gives less blood, so some tests need a sample from a vein. Each test's page names the ways you can give your sample.",
    },
  ];
}

/** The questions on the ferritin guide and in its FAQ data. */
export function ferritinGuideFaqs(tables: PriceTables | null): GuideFaq[] {
  const ferritin = lowest(tables, "ferritin");
  const panel = lowest(tables, "iron-panel");
  return [
    {
      q: "What is the difference between ferritin and iron?",
      a: "Ferritin is a protein that stores iron inside your cells. A ferritin test shows how much iron you have in store. Serum iron is the iron in your blood at the time of the test.",
    },
    ...(ferritin || panel
      ? [
          {
            q: "How much do private ferritin and iron tests cost?",
            a: sentences(
              ferritin && `Our lowest ferritin price is ${ferritin}.`,
              panel && `Our lowest iron panel price is ${panel}.`,
              "Each price covers taking the sample.",
            ),
          },
        ]
      : []),
    {
      q: "Which test should I ask for if I feel tired?",
      a: "Speak to your GP first. Tiredness has many causes, and your GP can order these tests free of charge on the NHS when you need them.",
    },
    {
      q: "Can ferritin be normal but iron still low?",
      a: "Yes. Inflammation or infection can raise ferritin while iron in your blood stays low. A clinician can read ferritin beside transferrin saturation and CRP, a marker of inflammation.",
    },
    {
      q: "What is a healthy ferritin level in the UK?",
      a: "Each laboratory sets its own range and prints it on your report. Ask your GP about a result outside that range.",
    },
    {
      q: "Do I need to fast for a ferritin or iron test?",
      a: "Follow the instructions your provider sends. Iron changes through the day, so some providers ask for a morning sample before you eat.",
    },
  ];
}
