import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The box a visitor ticks names the company and the way: Claude, made by
// Anthropic, through Lovable, and Gemini, made by Google, through Lovable for
// the blood report. A secret must not be able to change either.

const read = (path: string) => readFileSync(path, "utf8");

describe("where a visitor's words go", () => {
  it.each([
    "supabase/functions/ai-human-context/index.ts",
    "supabase/functions/hidden-gap-detector/index.ts",
    "src/routes/api/public/assistant.ts",
  ])("%s uses Claude through Lovable alone", (path) => {
    const source = read(path);
    expect(source).toMatch(/\bvisitorClaudeAccess\(/);
    expect(source).not.toMatch(/\bresolveClaudeAccess\b|\bclaudeAccess\(/);
    expect(source).not.toContain("ANTHROPIC_API_KEY");
  });

  it("the blood report uses a Google model through Lovable alone", () => {
    const source = read("supabase/functions/blood-test-analysis/index.ts");
    expect(source).toMatch(/const MODEL = "google\/[\w.-]+";/);
    expect(source).toMatch(/\baskGateway\(\s*\{\s*model: MODEL,/);
    expect(source).toContain('Deno.env.get("LOVABLE_API_KEY")');
    expect(source).not.toMatch(/ClaudeAccess|ANTHROPIC_API_KEY/);
    const gateway = read("supabase/functions/_shared/lovable-gateway.ts");
    expect(gateway).toMatch(
      /GATEWAY_URL = "https:\/\/ai\.gateway\.lovable\.dev\//,
    );
    expect(gateway).not.toMatch(/Deno\.env|process\.env/);
  });
});
