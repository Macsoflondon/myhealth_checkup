import { readdirSync, readFileSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// The owner had every OpenAI system replaced with Claude on 29/12/2026. This
// fails when code, a prompt, a setting or a package names one again. Crawler
// names such as GPTBot in functions/ do not match.

const ROOT = resolve(import.meta.dirname, "../../../..");
const SELF = "src/lib/ci/__tests__/no-openai.test.ts";
const TEXT = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  ".json",
  ".css",
  ".md",
  ".toml",
  ".html",
  ".sh",
  ".sql",
  ".yml",
]);
/** Files that must name it, with the reason. */
const MUST_NAME_IT = new Set([
  // Finds a leaked key of that service.
  "scripts/check-secrets.sh",
  // Proves the health check ignores rows logged before the change.
  "scripts/sql-tests/system-health.test.sql",
]);
const NAMES = /open[-_]?ai(?![a-z])|\bgpt-?\d|chatgpt/i;

const files = (dir: string): string[] =>
  readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory())
      return entry.name === "node_modules" ? [] : files(path);
    return TEXT.has(extname(entry.name)) ? [path] : [];
  });

describe("no OpenAI", () => {
  it("knows each form the name took", () => {
    for (const text of [
      "OPENAI_API_KEY",
      "Open_AI_API_KEY",
      '"@ai-sdk/openai"',
      "openai/gpt-6-astra",
      "gpt-4o-mini",
      "gpt-5-2025-08-07",
      "https://api.openai.com/v1",
      "ChatGPT",
    ])
      expect(text).toMatch(NAMES);
    for (const text of ["Open AI assistant chat", "openAir", "cdn.gpteng.co"])
      expect(text).not.toMatch(NAMES);
  });

  it("appears nowhere in the site, the functions, the scripts, the workflows or the packages", () => {
    const all = [
      ...files("src"),
      ...files("supabase/functions"),
      ...files("functions"),
      ...files("scripts"),
      ...files(".github"),
      "supabase/config.toml",
      "package.json",
      "bun.lock",
    ];
    expect(all.length).toBeGreaterThan(1000);
    const hits = all
      .filter((path) => path !== SELF && !MUST_NAME_IT.has(path))
      .flatMap((path) =>
        readFileSync(join(ROOT, path), "utf8")
          .split("\n")
          .flatMap((line, index) =>
            NAMES.test(line)
              ? [`${relative(ROOT, join(ROOT, path))}:${index + 1}`]
              : [],
          ),
      );
    expect(hits).toEqual([]);
  });
});
