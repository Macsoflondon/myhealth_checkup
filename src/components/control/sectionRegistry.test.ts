import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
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

  it("opens Price sync for the retired Test upload tab", () => {
    // /admin/test-upload redirects to /control/test-upload, which follows this.
    expect(SECTION_ALIASES["test-upload"]).toBe("scrapers");
  });
});

/**
 * Prices come from the six-hourly sync. Test upload and two edge functions
 * wrote lists kept in the code over the live prices (28 December 2026).
 */
describe("catalogue prices", () => {
  const read = (dir: string) =>
    readdirSync(dir, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
      .map((f) => join(dir, f))
      .filter((f) => !f.includes("node_modules") && !f.includes("_vendor"))
      .map((file) => ({ file, source: readFileSync(file, "utf8") }));

  it("are never written straight from the dashboard", () => {
    const writes =
      /from\(\s*"provider_tests"\s*\)\s*\.(insert|update|upsert|delete)\(/;
    const dashboard = [
      ...read("src/components/control"),
      ...read("src/components/admin"),
      ...read("src/pages").filter(({ file }) => /\/Admin/.test(file)),
    ];
    expect(
      dashboard.filter(({ source }) => writes.test(source)).map((f) => f.file),
    ).toEqual([]);
  });

  it("are never held in an edge function that writes the catalogue", () => {
    const priceLiterals = /\bprice:\s*\d+(\.\d+)?\s*,/g;
    expect(
      read("supabase/functions")
        .filter(
          ({ source }) =>
            source.includes('"provider_tests"') &&
            (source.match(priceLiterals)?.length ?? 0) > 1,
        )
        .map((f) => f.file),
    ).toEqual([]);
  });
});
