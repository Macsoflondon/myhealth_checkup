import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

const sourceRoot = join(process.cwd(), "src");
// Brand identity is deliberately owner-sized. ErrorBoundary's two diagnostic
// blocks are exclusively verified-admin/MFA content, not public page text.
const brandBarAllowlist = new Set([
  "components/layout/BrowseByCategoryBar.tsx",
]);
const adminOnlyFiles = new Set(["components/common/ErrorBoundary.tsx"]);

/** Under 12 pixels, or under 0.75rem, which is 12 pixels. */
const TOO_SMALL =
  /text-\[(?:(?:\d|1[01])(?:\.\d+)?px|0?\.(?:[0-6]\d*|7(?:[0-4]\d*)?)rem)\]|fontSize:\s*["'`]?(?:\d|1[01])(?:\.\d+)?(?:px)?["'`]?\s*(?:[,}]|$)/;

function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory())
      return /^(admin|control|os)$/.test(entry.name) ? [] : files(path);
    return /\.(tsx?|jsx?)$/.test(entry.name) &&
      !/\.(test|spec)\./.test(entry.name) &&
      !/^(Admin|Control)/.test(entry.name)
      ? [path]
      : [];
  });
}

describe("public typography floor", () => {
  it("knows a small size however it is written", () => {
    for (const small of [
      "text-[10px]",
      "text-[9px]",
      "text-[11.5px]",
      "text-[0.65rem]",
      "text-[.7rem]",
      "fontSize: 10,",
      'fontSize: "11px" }',
    ])
      expect(TOO_SMALL.test(small), small).toBe(true);
    for (const fine of [
      "text-[12px]",
      "text-[0.75rem]",
      "text-[1.1rem]",
      "fontSize: 12,",
      'fontSize: "1.5rem"',
    ])
      expect(TOO_SMALL.test(fine), fine).toBe(false);
  });

  it("rejects public text under 12px, in pixels or rem, outside the deliberate brand bar", () => {
    const failures = ["components", "pages"]
      .flatMap((directory) => files(join(sourceRoot, directory)))
      .flatMap((path) => {
        const name = relative(sourceRoot, path);
        if (brandBarAllowlist.has(name) || adminOnlyFiles.has(name)) return [];
        return readFileSync(path, "utf8")
          .split("\n")
          .flatMap((line, index) =>
            TOO_SMALL.test(line) ? [`${name}:${index + 1}`] : [],
          );
      });
    expect(failures).toEqual([]);
  });
});
