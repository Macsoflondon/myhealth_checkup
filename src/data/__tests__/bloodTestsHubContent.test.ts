import { describe, expect, it } from "vitest";
import {
  ALL_IN_PRICE_SECTION,
  BLOOD_TESTS_HUB_META,
  FAQ_HEADING,
  FEE_NOTES_INTRO,
  HUB_NOTICE,
  HUB_SECTIONS,
  bloodTestFaqs,
  hubIntro,
  leftOutNote,
  parseInlineLinks,
  plainText,
} from "@/data/bloodTestsHubContent";
import { HUB_GROUPS, type BloodTestsHub } from "@/services/blood-tests-hub";
import { withBrand } from "@/lib/seo/route-head";

const row = (total: number, priceIsAllIn = true) => ({
  id: `id-${total}`,
  providerId: "medichecks",
  provider: "Medichecks",
  testName: "Test",
  biomarkerCount: 1,
  total,
  priceNote: null,
  priceIsAllIn,
  sample: "Finger-prick",
  collection: "Home kit",
  turnaround: "2 working days",
  href: "/provider/medichecks/tests/id",
});

const hub: BloodTestsHub = {
  totalTests: 621,
  providerCount: 9,
  checkedFrom: "2026-12-23T00:14:01Z",
  checkedTo: "2026-12-23T06:32:13Z",
  groups: [
    {
      key: "full-body",
      title: "Full body blood tests",
      rule: "",
      links: [],
      rows: [row(69), row(72)],
      leftOut: [],
    },
    {
      key: "testosterone",
      title: "Testosterone tests",
      rule: "",
      links: [],
      rows: [row(19), row(29)],
      leftOut: [],
    },
  ],
  feeNotes: [],
};

const sectionText = (section: (typeof HUB_SECTIONS)[number]) => [
  section.heading,
  ...section.paragraphs,
  ...(section.bullets ?? []),
  ...(section.after ?? []),
];

/** Every sentence of prose on the page, without table cells or provider notes. */
const pageProse = () =>
  [
    BLOOD_TESTS_HUB_META.heading,
    hubIntro(hub),
    HUB_NOTICE,
    ...HUB_GROUPS.flatMap((group) => [
      group.title,
      group.rule,
      ...group.links.map((link) => link.label),
    ]),
    ...sectionText(ALL_IN_PRICE_SECTION),
    FEE_NOTES_INTRO,
    ...HUB_SECTIONS.flatMap(sectionText),
    FAQ_HEADING,
    ...bloodTestFaqs(hub).flatMap((faq) => [faq.question, faq.answer]),
  ].map(plainText);

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

describe("blood tests hub copy", () => {
  it("meets the content plan's 1,000 to 1,100 word hub length", () => {
    const total = pageProse().reduce((sum, text) => sum + words(text), 0);
    expect(total).toBeGreaterThanOrEqual(1000);
    expect(total).toBeLessThanOrEqual(1100);
  });

  it("keeps the title and description inside the plan's limits", () => {
    expect(withBrand(BLOOD_TESTS_HUB_META.title).length).toBeLessThanOrEqual(
      60,
    );
    expect(BLOOD_TESTS_HUB_META.description.length).toBeLessThanOrEqual(155);
  });

  it("uses no em dashes", () => {
    for (const text of pageProse()) expect(text).not.toMatch(/\u2014/);
  });

  it("answers the cost question from the live tables", () => {
    const [cost] = bloodTestFaqs(hub);
    expect(cost.answer).toContain("costs £19 all-in");
    expect(cost.answer).toContain("start at £69 all-in");
  });

  it("quotes no price that leaves out the blood draw", () => {
    const [cost] = bloodTestFaqs({
      ...hub,
      groups: hub.groups.map((group) => ({
        ...group,
        rows: [row(group.key === "full-body" ? 59 : 15, false), ...group.rows],
      })),
    });
    expect(cost.answer).toContain("costs £19 all-in");
    expect(cost.answer).toContain("start at £69 all-in");
  });

  it("drops the full body sentence when that table is missing", () => {
    const [cost] = bloodTestFaqs({
      ...hub,
      groups: hub.groups.filter((group) => group.key !== "full-body"),
    });
    expect(cost.answer).not.toContain("Full body");
    expect(cost.answer).toContain("costs £19 all-in");
  });

  it("names providers left out of a table's ranking, in plain words", () => {
    expect(leftOutNote([])).toBeNull();
    expect(leftOutNote(["Medichecks"])).toBe(
      "Medichecks also sells tests like these. Its prices leave out the cost of the blood draw, so we do not rank it here.",
    );
    expect(leftOutNote(["Lola Health", "Medichecks"])).toBe(
      "Lola Health and Medichecks also sell tests like these. Their prices leave out the cost of the blood draw, so we do not rank them here.",
    );
    expect(leftOutNote(["Clinilabs", "Lola Health", "Medichecks"])).toMatch(
      /^Clinilabs, Lola Health and Medichecks also sell /,
    );
    expect(leftOutNote(["A", "B", "C"])).not.toMatch(/\u2014/);
  });

  it("links only to internal pages", () => {
    const links = [
      ...ALL_IN_PRICE_SECTION.paragraphs,
      ...HUB_SECTIONS.flatMap(sectionText),
    ].flatMap((text) =>
      parseInlineLinks(text).filter((segment) => segment.kind === "link"),
    );
    expect(links.length).toBeGreaterThan(0);
    for (const link of links)
      expect(link.kind === "link" && link.to).toMatch(/^\/[a-z]/);
  });

  it("splits inline link markup into text and links", () => {
    expect(parseInlineLinks("Read [our guide](/guides/x) first.")).toEqual([
      { kind: "text", text: "Read " },
      { kind: "link", text: "our guide", to: "/guides/x" },
      { kind: "text", text: " first." },
    ]);
  });
});
