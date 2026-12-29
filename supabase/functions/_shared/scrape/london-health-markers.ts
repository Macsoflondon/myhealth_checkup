// Reads the biomarkers London Health Company publishes for a test, from the
// product description in its feed (the same text as its product page).
//
// The pages use several layouts, tried in this order:
//  1. an itemised section ("Biomarkers included", "What's tested (11
//     biomarkers)", "What does this test measure?"), one marker a line or
//     grouped as "Liver function: ALT, AST, ...";
//  2. one sentence that says what the test measures;
//  3. the markers named in the product title.
//
// Nothing is guessed. When the page states a number, a list is used only if
// it adds up to that number. A list read from a sentence or a title is used
// only if the platform's biomarker library knows every name in it, so prose
// can never become a marker.
import type { BiomarkerNames } from "./biomarker-names.ts";
import { htmlToText } from "./html.ts";
import { splitMarkerList, tidyMarker } from "./provider-markers.ts";
import type { PublishedMarkers } from "./review-items.ts";

const NUMBER_WORDS = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
];

/** Headings of the section that itemises what is measured. */
const MARKER_HEADING =
  /^(?:biomarkers? included|parameters? tested|what['’]s (?:tested|included\W+this panel measures)|what is tested|what (?:does|this)\b.*\bmeasures?)\b/i;

const plain = (html: string): string =>
  htmlToText(html).replace(/\s+/g, " ").trim();

/** The description split at its main headings, FAQ answers left out. */
function sections(bodyHtml: string): Array<{ heading: string; html: string }> {
  const main =
    bodyHtml.split(
      /<h2[^>]*>\s*(?:<[^>]+>\s*)*(?:frequently asked questions|faqs?)\b/i,
    )[0] ?? "";
  const parts = main.split(/<h2[^>]*>/i);
  return parts.map((part, index) => {
    if (index === 0) return { heading: "", html: part };
    const end = part.search(/<\/h2>/i);
    return end < 0
      ? { heading: "", html: part }
      : { heading: plain(part.slice(0, end)), html: part.slice(end) };
  });
}

/** "16 biomarkers", "checks six markers", "five kidney and metabolic markers". */
function statedCount(text: string): number | null {
  const match =
    /\b(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(?:[a-z-]+\s+){0,4}(?:bio)?(?:markers?|parameters?)\b/i.exec(
      text,
    );
  const raw = (match?.[1] ?? "").toLowerCase();
  if (!raw) return null;
  const word = NUMBER_WORDS.indexOf(raw);
  const count = word >= 0 ? word : Number(raw);
  return count > 0 ? count : null;
}

/** Drops a bracketed remark ("albumin is shared with..."), keeps a full name. */
const withoutRemark = (name: string): string =>
  name.replace(/\s*\(([^)]*)\)\s*$/, (whole, inner: string) =>
    /^(?:an?|the)\s/i.test(inner) || inner.trim().split(/\s+/).length > 4
      ? ""
      : whole,
  );

const markerNames = (text: string): string[] =>
  splitMarkerList(text.replace(/\.\s*$/, ""))
    .map((name) =>
      tidyMarker(withoutRemark(name.replace(/^(?:your|and)\s+/i, ""))),
    )
    .filter(Boolean);

/** Text before the first colon that is not inside brackets. */
function splitAtColon(line: string): { label: string; rest: string } | null {
  let depth = 0;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    // "cholesterol:HDL ratio" is one name, so a label's colon has a space.
    else if (ch === ":" && depth === 0 && /\s|$/.test(line[i + 1] ?? ""))
      return { label: line.slice(0, i).trim(), rest: line.slice(i + 1).trim() };
  }
  return null;
}

/** Two readings of one list line: its label as the marker, or its group. */
function readLine(line: string): { asLabel: string[]; asGroup: string[] } {
  const parts = splitAtColon(line);
  if (!parts) {
    const names = markerNames(line);
    return { asLabel: names, asGroup: names };
  }
  const grouped = /^(.*?)\s*\((\d+)\)$/.exec(parts.label);
  if (grouped) {
    // "HbA1c (1): ..." is the marker itself, "Cholesterol (6): ..." a group.
    const names =
      grouped[2] === "1"
        ? markerNames(grouped[1] ?? "")
        : markerNames(parts.rest);
    return { asLabel: names, asGroup: names };
  }
  return {
    asLabel: markerNames(parts.label),
    asGroup: markerNames(parts.rest),
  };
}

const unique = (names: readonly string[]): string[] => {
  const seen = new Set<string>();
  return names.filter((name) => {
    const key = name.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** What a sentence says the test measures, or null. */
function measuredInSentence(text: string): string | null {
  for (const pattern of [
    /\b(?:this|the) (?:test|kit) measures ([^.:]+?) only\b/i,
    /\bthis (?:quantitative )?(?:blood )?(?:test|kit) measures (?:the (?:levels?|amount) of |the )?([^.]+?)(?: levels?)?(?: in your (?:blood|sample)|, the\b|\s*:|\.)/i,
    /\bgives you the levels of ([^.]+?) in your blood\b/i,
    /\bdesigned to measure your ([^.]+?) levels\b/i,
    /\breport includes ([^.]+)\./i,
    /^(?:measure|check) (?:your )?([^.]+?)(?: levels?)? with an at-home\b/i,
  ]) {
    const found = pattern.exec(text)?.[1];
    if (found) return found;
  }
  return null;
}

/** Markers named in a title: "(ApoB, Cholesterol, LDL)" or "| Vitamin D, Ferritin & Folate". */
function namedInTitle(title: string): string[] {
  const listed =
    /\(([^()]*,[^()]*)\)/.exec(title)?.[1] ??
    /\|\s*([^|]*(?:,|&)[^|]*)$/.exec(title)?.[1] ??
    "";
  return listed ? markerNames(listed.replace(/\s*&\s*/g, " and ")) : [];
}

export function parseLondonHealthMarkers(
  product: { title: string; body_html?: string | null },
  names: BiomarkerNames | null,
): PublishedMarkers {
  const body = product.body_html ?? "";
  if (!body.trim())
    return {
      list: null,
      count: statedCount(product.title),
      reason: "the provider publishes no description",
    };
  const parts = sections(body);
  const lead = [...(parts[0]?.html ?? "").matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
    .slice(0, 3)
    .map((paragraph) => plain(paragraph[1] ?? ""));
  const listed = parts.find(
    (part) => MARKER_HEADING.test(part.heading) && /<li[\s>]/i.test(part.html),
  );
  const count =
    statedCount(product.title) ??
    statedCount(listed?.heading ?? "") ??
    statedCount(lead.join(" "));
  const adds = (list: readonly string[]): boolean =>
    list.length > 0 && (count === null || list.length === count);
  const known = (list: readonly string[]): boolean =>
    names !== null &&
    list.length > 0 &&
    list.every((name) => names.resolve(name) !== null);

  if (listed) {
    const lines = [...listed.html.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map(
      (line) => readLine(plain(line[1] ?? "")),
    );
    const asLabels = unique(lines.flatMap((line) => line.asLabel));
    const asGroups = unique(lines.flatMap((line) => line.asGroup));
    // A label is the marker ("Creatinine: a waste product...") when the
    // labels add up to the stated number, or, with none stated, when every
    // one is known. Text after a colon is a list of markers only when it
    // adds up and every name is known: an explanation has commas too.
    if (adds(asLabels) && (count !== null || known(asLabels)))
      return { list: asLabels, count, reason: "" };
    if (adds(asGroups) && known(asGroups))
      return { list: asGroups, count, reason: "" };
    return {
      list: null,
      count,
      reason:
        count === null
          ? "the page lists items our biomarker library does not know"
          : `the page states ${count} biomarkers but its list does not add up to that`,
    };
  }

  const headed = parts.filter((part) => MARKER_HEADING.test(part.heading));
  const sentences = [
    // "What is tested? Serum ferritin, a measure of your body's iron stores."
    ...headed.map((part) => {
      const first = plain(
        /<p[^>]*>([\s\S]*?)<\/p>/i.exec(part.html)?.[1] ?? "",
      );
      return measuredInSentence(first) ?? first.split(",")[0] ?? "";
    }),
    ...lead.map((paragraph) => measuredInSentence(paragraph) ?? ""),
  ];
  for (const sentence of sentences) {
    const list = unique(markerNames(sentence));
    if (adds(list) && known(list)) return { list, count, reason: "" };
  }
  const titled = unique(namedInTitle(product.title));
  if (adds(titled) && known(titled)) return { list: titled, count, reason: "" };
  return {
    list: null,
    count,
    reason:
      count === null
        ? "the page does not itemise what is measured"
        : `the page states ${count} biomarkers but does not name them`,
  };
}
