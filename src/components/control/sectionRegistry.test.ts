import { describe, expect, it } from "vitest";
import {
  CONTROL_SECTIONS,
  DEFAULT_SECTION,
  SECTION_ALIASES,
  SECTION_GROUPS,
  getSection,
} from "./sectionRegistry";

describe("section registry", () => {
  it("gives every section its own slug and a known group", () => {
    const slugs = CONTROL_SECTIONS.map((s) => s.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    const groups = new Set(SECTION_GROUPS.map((g) => g.id));
    expect(CONTROL_SECTIONS.filter((s) => !groups.has(s.group))).toEqual([]);
    expect(getSection(DEFAULT_SECTION)).toBeDefined();
  });

  it("sends every retired address to a section that exists", () => {
    for (const [from, to] of Object.entries(SECTION_ALIASES)) {
      expect(getSection(from), `${from} is retired`).toBeUndefined();
      expect(getSection(to), `${from} opens ${to}`).toBeDefined();
    }
  });
});
