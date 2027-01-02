import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CONTROL_SECTIONS,
  DEFAULT_SECTION,
  SECTION_ALIASES,
  sectionAlias,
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

  it("describes what each screen shows, in an admin's words", () => {
    // Each of these was promised until 31/12/2026 and is on no such screen.
    const absent: Record<string, RegExp> = {
      overview: /build|environment/i,
      audits: /accessibility|performance|content/i,
      logs: /\bauth|crawler/i,
      notifications: /every subsystem|prioriti/i,
      "clinical-safety": /decisions|engine|live/i,
      "change-log": /every admin action/i,
      live: /^Rate limits, CSP/,
    };
    for (const [slug, promise] of Object.entries(absent))
      expect(getSection(slug)?.description, slug).not.toMatch(promise);
    for (const { slug, description } of CONTROL_SECTIONS) {
      expect(description, slug).not.toMatch(/[a-z]_[a-z]|\u2014|;/);
      expect(description, slug).toMatch(/\.$/);
    }
  });

  it("sends every retired address to a section that exists", () => {
    for (const [from, to] of Object.entries(SECTION_ALIASES)) {
      expect(getSection(from), `${from} is retired`).toBeUndefined();
      expect(getSection(to), `${from} opens ${to}`).toBeDefined();
    }
  });

  it("only follows addresses that were renamed", () => {
    expect(sectionAlias("analytics")).toBe("clicks");
    for (const slug of ["constructor", "__proto__", "toString", "nope", ""])
      expect(sectionAlias(slug), slug).toBeNull();
  });

  it("has no Test upload section: only a price sync adds a test", () => {
    // Until 30/12/2026 it offered tests typed into the code, at typed prices.
    expect(SECTION_ALIASES["test-upload"]).toBe("scrapers");
    const typed = import.meta.glob([
      "/src/lib/admin/test-upload*",
      "/src/data/{medichecks,londonLaboratory}Tests.ts",
    ]);
    expect(Object.keys(typed)).toEqual([]);
  });

  it("opens a page for every section", async () => {
    const source = readFileSync(
      "src/components/control/sectionRegistry.ts",
      "utf8",
    );
    const pages = [
      ...source.matchAll(/lazy\(\s*\(\) =>\s*import\("([^"]+)"\)/g),
    ]
      .map((match) => match[1])
      .map((path) =>
        path.startsWith("@/")
          ? path.replace("@/", "/src/")
          : path.replace("./", "/src/components/control/"),
      );
    expect(pages).toHaveLength(CONTROL_SECTIONS.length);
    const files = import.meta.glob<{ default: unknown }>([
      "/src/components/control/sections/*Section.tsx",
      "/src/pages/Admin*Page.tsx",
    ]);
    for (const page of pages) {
      const load = files[`${page}.tsx`];
      expect(load, `${page} exists`).toBeDefined();
      expect(typeof (await load()).default, page).toBe("function");
    }
  }, 60_000);
});
