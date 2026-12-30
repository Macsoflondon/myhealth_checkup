import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * What a page says about a test comes from the listed row, and a gap shows as
 * a gap. Until 30/12/2026 a hand-typed list of Goodbody tests (biomarkers and
 * result times) filled gaps in the details dialog and in the test lookup, for
 * any provider, because the lookup never selected provider_id. It showed two
 * markers on a 295-allergen test.
 */
const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory())
      return entry.name === "__tests__" ? [] : sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name)
      ? [path]
      : [];
  });

// The Crux Control Test upload tab compares two typed lists with the live
// catalogue. Nothing on the public site may read them.
const ADMIN_ONLY = new Set(["src/lib/admin/test-upload-plan.ts"]);

describe("typed test data", () => {
  it("has no hand-typed Goodbody test details", () => {
    expect(existsSync("src/data/goodbodyTestDetails.ts")).toBe(false);
    expect(existsSync("src/data/goodbodyTests.ts")).toBe(false);
  });

  it("is read by no public page, component, hook or helper", () => {
    const typedList =
      /from\s+["']@\/data\/(?:[A-Za-z]*(?:Tests|TestDetails|TestData)|compare\/(?:realProviderData|mappedTestData|medichecksData|londonLabData))["']/;
    const readers = sources("src")
      .filter((path) => !ADMIN_ONLY.has(path))
      .filter((path) => typedList.test(readFileSync(path, "utf8")));
    expect(readers).toEqual([]);
  });

  it("names no picture on a provider's own server", () => {
    // Logos are bundled and test pictures come from the listed row. A typed
    // address on a provider's site breaks when they move the file, and the
    // image policy refuses it (the grouped table held five until 30/12/2026).
    const remotePicture =
      /https?:\/\/[a-z0-9.-]*(?:medichecks|randoxhealth|goodbodyclinic|londonmedicallaboratory|lolahealth|clinilabs|medical-diagnosis|londonhealthcompany|sportsbloodtests)\.[a-z.]+\/[^"'`\s]*\.(?:svg|png|jpe?g|webp|gif|avif)/i;
    const holders = sources("src").filter((path) =>
      remotePicture.test(readFileSync(path, "utf8")),
    );
    expect(holders).toEqual([]);
  });
});
