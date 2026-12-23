import { formatFeeAmount } from "@/lib/comparisonFormat";
import type { BloodTestsHub } from "@/services/blood-tests-hub";

/**
 * Copy for the /tests/blood-tests hub (content plan, keyword row "private
 * blood test, full body blood test, compare blood tests UK"). The plan sets
 * hub pages at 1,000 to 1,100 words; bloodTestsHubContent.test.ts counts them.
 *
 * Inline links use [label](/path). The page turns them into router links.
 */

export const BLOOD_TESTS_HUB_PATH = "/tests/blood-tests";

export const BLOOD_TESTS_HUB_META = {
  title: "Compare private blood tests UK | myhealth checkup",
  description:
    "Compare private blood tests and full body blood tests from UK providers: all-in prices, biomarkers, sample methods and result times side by side.",
  heading: "Compare private blood tests in the UK",
} as const;

export interface HubSection {
  id: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  /** Paragraphs shown after the bullets. */
  after?: string[];
}

/** Opening paragraph, with the live counts. */
export const hubIntro = (
  hub: Pick<BloodTestsHub, "totalTests" | "providerCount">,
) =>
  `We list ${hub.totalTests} private blood tests from ${hub.providerCount} UK providers. The tables below compare the most-booked tests side by side: all-in price, biomarkers, sample type and result times. Each table ranks up to five providers by their cheapest all-in price, lowest first.`;

export const HUB_NOTICE =
  "myhealth checkup compares tests. We do not diagnose, give medical advice or take samples. If you have symptoms, speak to your GP first.";

/** Shown straight after the tables. */
export const ALL_IN_PRICE_SECTION: HubSection = {
  id: "all-in-price",
  heading: "What the all-in price includes",
  paragraphs: [
    "Providers advertise a test price, but you often pay more before a lab sees your blood. Our all-in price adds the fees every buyer pays: the phlebotomy fee (the charge for a trained person to take blood from your arm), kit postage, or a doctor's review the provider requires. We leave out optional extras such as a nurse home visit. If a provider leaves the blood draw to you, its price is not all-in, so we name it under the table instead of ranking it.",
  ],
};

/**
 * Shown under a table that leaves providers out of its ranking because their
 * matching prices do not include the blood draw. Null when none are left out.
 */
export function leftOutNote(names: readonly string[]): string | null {
  if (names.length === 0) return null;
  if (names.length === 1)
    return `${names[0]} also sells tests like these. Its prices leave out the cost of the blood draw, so we do not rank it here.`;
  const list = `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${list} also sell tests like these. Their prices leave out the cost of the blood draw, so we do not rank them here.`;
}

export const FEE_NOTES_INTRO =
  "Each provider describes its collection fees in its own words:";

export const HUB_SECTIONS: readonly HubSection[] = [
  {
    id: "what-it-measures",
    heading: "What a private blood test measures",
    paragraphs: [
      "A blood test measures biomarkers: substances in your blood that a lab can count, such as a hormone, a vitamin or a type of cell. A full blood count looks at red cells, white cells and platelets. Liver and kidney markers show how well those organs clear waste. A lipid profile measures the fats in your blood, and HbA1c reflects your average blood sugar over two to three months.",
      "A full body blood test bundles many of these into one panel. The name has no fixed meaning: one provider's panel measures 20 biomarkers and another's more than 50, so open each test page to see the full list.",
    ],
  },
  {
    id: "sample",
    heading: "Finger-prick or blood draw",
    paragraphs: [
      "A finger-prick kit lets you collect a few drops of blood at home and post them to the lab. Some kits use a small device on your upper arm instead; labs call both capillary samples. A venous sample comes from a vein in your arm and needs a phlebotomist at a clinic or a home visit. Some biomarkers need more blood than a home kit gives, so providers ask for a venous sample.",
      "A home sample can fail if the blood clots or the tube arrives underfilled. Our [finger-prick blood test guide](/guides/finger-prick-blood-test) explains how to collect a good sample.",
    ],
  },
  {
    id: "choose",
    heading: "How to choose a blood test",
    paragraphs: [
      "Start with your reason for testing. If you have symptoms, see your GP: the NHS tests you free of charge when a doctor decides you need it. Adults aged 40 to 74 in England can also have a free NHS Health Check every five years, which includes a cholesterol test.",
      "For any other reason, choose the panel that answers your question and check four things:",
    ],
    bullets: [
      "Biomarkers: the exact markers, not only the count.",
      "Laboratory: accreditation by UKAS (the United Kingdom Accreditation Service) to ISO 15189, the standard for medical laboratories.",
      "Clinic: registration with the Care Quality Commission (CQC) for clinics in England.",
      "Report: whether a doctor reviews your results, and the cost.",
    ],
    after: [
      "Our [test finder](/find-test) suggests tests from your answers to a few questions.",
    ],
  },
  {
    id: "limits",
    heading: "What a blood test cannot tell you",
    paragraphs: [
      "Hormone levels change through the day and the month, and illness, hard exercise, alcohol and some medicines shift results. Labs compare your result with a reference range, the span that covers most healthy adults. A result just outside it is not always a problem, and a result inside it does not rule out disease.",
      "A PSA test cannot tell you whether you have prostate cancer: an enlarged prostate or an infection can raise PSA, and some cancers do not. Talk to your GP about the benefits and risks before you book one, and take any result that worries you to your GP.",
    ],
  },
  {
    id: "method",
    heading: "How we compare tests",
    paragraphs: [
      "We read each provider's prices, biomarker lists and fees from its own website every six hours. We order every table by all-in price alone, and no provider pays for a place. Some booking links on our site earn us a commission, which never changes the order.",
      "We list a provider only when it meets the accreditation standards for its service. Read [how we rank tests](/how-we-rank) and our [affiliate disclosure](/affiliate-disclosure).",
    ],
  },
];

export const FAQ_HEADING = "Private blood test questions";

export interface HubFaq {
  question: string;
  answer: string;
}

/**
 * The questions shown on the page and in its FAQPage data. Both come from
 * this one function and the same hub data, so they always match.
 */
export function bloodTestFaqs(hub: BloodTestsHub): HubFaq[] {
  // Quote only prices that cover the blood draw: a row whose draw the
  // buyer arranges is cheaper on paper but not all-in.
  const allIn = (rows: BloodTestsHub["groups"][number]["rows"]) =>
    rows.filter((row) => row.priceIsAllIn).map((row) => row.total);
  const cheapest = Math.min(
    ...hub.groups.flatMap((group) => allIn(group.rows)),
  );
  const fullBodyFrom =
    allIn(
      hub.groups.find((group) => group.key === "full-body")?.rows ?? [],
    )[0] ?? null;
  const costAnswer = [
    Number.isFinite(cheapest)
      ? `The cheapest test in the tables above costs ${formatFeeAmount(cheapest)} all-in.`
      : null,
    fullBodyFrom != null
      ? `Full body panels of 20 or more biomarkers start at ${formatFeeAmount(fullBodyFrom)} all-in.`
      : null,
    "Prices change, so check the date above.",
  ]
    .filter(Boolean)
    .join(" ");

  return [
    {
      question: "How much does a private blood test cost in the UK?",
      answer: costAnswer,
    },
    {
      question: "What is a full body blood test?",
      answer:
        "A panel that checks several parts of your health at once, usually blood cells, liver and kidney function, cholesterol and blood sugar. No standard defines the term, so panels with similar names can measure different things.",
    },
    {
      question: "Are private blood tests accurate?",
      answer:
        "Accuracy depends on the laboratory and the sample. UKAS, the United Kingdom Accreditation Service, assesses medical laboratories against ISO 15189, the international standard for their quality and competence. A home sample that clots or arrives late can give an unreliable result.",
    },
    {
      question: "Do I need to fast before a blood test?",
      answer:
        "Some tests ask you to fast, often for 8 to 12 hours, and some, such as testosterone, need a morning sample. Follow the instructions your provider sends, and drink water as normal unless they say otherwise.",
    },
    {
      question: "How long do results take?",
      answer:
        "From the same day at some clinics to two weeks or more for specialist tests. The tables show each provider's own estimate, usually in working days.",
    },
    {
      question: "Can I have a blood test on the NHS instead?",
      answer:
        "Yes. If your GP decides you need a test, the NHS does it free of charge. People choose private tests to check markers their GP has not offered, or to get results sooner.",
    },
  ];
}

/** "[label](/path)" segments for the page to render as links. */
export type InlineSegment =
  { kind: "text"; text: string } | { kind: "link"; text: string; to: string };

export function parseInlineLinks(text: string): InlineSegment[] {
  const segments: InlineSegment[] = [];
  const pattern = /\[([^\]]+)\]\((\/[^)\s]*)\)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > last)
      segments.push({ kind: "text", text: text.slice(last, start) });
    segments.push({ kind: "link", text: match[1], to: match[2] });
    last = start + match[0].length;
  }
  if (last < text.length)
    segments.push({ kind: "text", text: text.slice(last) });
  return segments;
}

/** Plain text of a paragraph, with link markup removed. */
export const plainText = (text: string): string =>
  parseInlineLinks(text)
    .map((segment) => segment.text)
    .join("");
