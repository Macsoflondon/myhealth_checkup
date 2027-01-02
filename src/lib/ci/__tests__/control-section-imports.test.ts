import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Every Crux Control section is its own download. The chart library and the
 * biomarker audit once came with all of them, through a shared file that
 * imported both. This follows the static imports of each section.
 */
const IMPORT =
  /(?:^|\n)\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/g;

function resolveFile(from: string, name: string): string | null {
  const base = name.startsWith("@/")
    ? join("src", name.slice(2))
    : name.startsWith(".")
      ? join(dirname(from), name)
      : null;
  if (!base) return null;
  return (
    ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]
      .map((end) => base + end)
      .find((file) => /\.tsx?$/.test(file) && existsSync(file)) ?? null
  );
}

/** Every module a file brings in with it: our files by path, others by name. */
function reached(start: string): Set<string> {
  const seen = new Set<string>([start]);
  const queue = [start];
  for (let file = queue.pop(); file; file = queue.pop()) {
    for (const [, name] of readFileSync(file, "utf8").matchAll(IMPORT)) {
      const next = resolveFile(file, name!);
      const id = next ?? name!;
      if (seen.has(id)) continue;
      seen.add(id);
      if (next) queue.push(next);
    }
  }
  return seen;
}

const DIR = "src/components/control/sections";
const sections = readdirSync(DIR)
  .filter((file) => file.endsWith("Section.tsx"))
  .map((file) => join(DIR, file));
const WITH_A_CHART = ["ClicksSection", "RevenueSection", "TrafficSection"];

describe("what a Crux Control section downloads", () => {
  it("follows imports", () => {
    const clicks = reached(join(DIR, "ClicksSection.tsx"));
    expect(clicks).toContain("recharts");
    expect(clicks).toContain("src/lib/os/format.ts");
  });

  it.each(sections)("%s brings the chart library only to draw one", (file) => {
    expect(reached(file).has("recharts")).toBe(
      WITH_A_CHART.some((name) => file.endsWith(`${name}.tsx`)),
    );
  });

  it("each is loaded on demand, never with the dashboard itself", () => {
    // One static import would put that section in every section's download.
    for (const file of [
      "src/components/control/sectionRegistry.ts",
      "src/pages/ControlPage.tsx",
    ])
      expect(
        [...reached(file)].filter((name) => sections.includes(name)),
        file,
      ).toEqual([]);
  });

  it("the Command centre leaves the biomarker audit out", () => {
    const command = [...reached(join(DIR, "CommandSection.tsx"))];
    expect(command.filter((file) => /biomarker/i.test(file))).toEqual([]);
  });
});
