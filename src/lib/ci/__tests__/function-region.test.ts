import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DATABASE_REGION } from "@/lib/function-region";

const read = (path: string) => readFileSync(path, "utf8");

/** Every call the site makes to a function, with the options it passes. */
function invocations(source: string, name: string): string[] {
  return source
    .split("supabase.functions.invoke")
    .slice(1)
    .map((rest) => rest.slice(0, rest.indexOf(");")))
    .filter((call) => call.includes(`"${name}"`));
}

describe("the AI tools run beside the database", () => {
  it("names the region the database is in", () => {
    expect(DATABASE_REGION).toBe("eu-west-2");
  });

  it.each([
    ["src/api/supabase/gapDetector.api.ts", "hidden-gap-detector"],
    ["src/components/ai/RecommendationEngine.tsx", "ai-human-context"],
    ["src/components/testFinder/TestFinderQuiz.tsx", "ai-human-context"],
  ])("%s asks for that region", (path, name) => {
    const calls = invocations(read(path), name);
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) expect(call).toContain("region: DATABASE_REGION");
  });

  it("the functions let a browser send the region header", () => {
    // Without it the browser's preflight fails and the tool stops working.
    const allowed = /"Access-Control-Allow-Headers":\s*"([^"]+)"/.exec(
      read("supabase/functions/_shared/cors.ts"),
    )?.[1];
    expect(allowed?.split(/,\s*/)).toContain("x-region");
    for (const fn of ["ai-human-context", "hidden-gap-detector"])
      expect(read(`supabase/functions/${fn}/index.ts`)).toContain(
        'from "../_shared/cors.ts"',
      );
  });
});
