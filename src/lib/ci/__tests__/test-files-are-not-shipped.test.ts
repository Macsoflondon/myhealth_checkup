import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * About twenty guards that read the whole tree leave out every file under a
 * __tests__ folder: what stands there is not the site's copy. That holds only
 * while no page, component or function loads such a file.
 */
const TEST_FILE =
  /(?:^|\/)(?:__tests__|fixtures)\/|[._](?:test|spec)(?:\.|$)|^src\/test\/|^tests\//;

const files = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, encoding: "utf8" })
    .map((file) => join(dir, file).replaceAll("\\", "/"))
    .filter((file) => /\.(?:tsx?|mjs|css)$/.test(file));

/** What a source loads: imports, re-exports, import() and import.meta.glob(). */
const LOADS =
  /(?:\bfrom|\bimport|\bimport\(|\bimport\.meta\.glob(?:<[^(]*>)?\(|@import)\s*["'`]([^"'`]+)["'`]/g;

const testFilesLoaded = (file: string, source: string): string[] =>
  [...source.matchAll(LOADS)]
    .map(([, path]) =>
      path!.startsWith(".")
        ? normalize(join(dirname(file), path!))
        : path!.replace(/^(?:@|\/src)\//, "src/"),
    )
    .filter((path) => TEST_FILE.test(path));

describe("files that are for tests", () => {
  it("are loaded by no page, component or function", () => {
    const shipped = [...files("src"), ...files("supabase/functions")].filter(
      (file) => !TEST_FILE.test(file) && !file.includes("/_vendor/"),
    );
    expect(shipped.length).toBeGreaterThan(900);
    const found = shipped.flatMap((file) =>
      testFilesLoaded(file, readFileSync(file, "utf8")).map(
        (path) => `${file} loads ${path}`,
      ),
    );
    expect(found).toEqual([]);
  });

  it("are seen however they are loaded", () => {
    for (const line of [
      'import rows from "./__tests__/fixtures/rows.json";',
      'import { rows } from "@/test/hard-rows";',
      'export * from "../data/__tests__/copy";',
      'const page = lazy(() => import("./x.test"));',
      'import copy from "../lib/__tests__/copy.txt?raw";',
      'import.meta.glob<{ url: string }>("/src/data/__tests__/*.json")',
      'import {\n  a,\n} from "../../test/query-stub";',
    ])
      expect(testFilesLoaded("src/lib/seo/page.ts", line), line).toHaveLength(
        1,
      );
    for (const line of [
      'import { test } from "@/lib/test-summary";',
      'import { Tests } from "@/components/tests/card";',
      "// fixtures stand in __tests__/",
    ])
      expect(testFilesLoaded("src/lib/page.ts", line), line).toEqual([]);
  });
});
