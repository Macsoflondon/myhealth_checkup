import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { migrationFile } from "@/test/migration-file";

// The owner had every OpenAI system replaced with Claude on 29/12/2026. This
// fails when code, a prompt, a setting or a package names one again. Crawler
// names such as GPTBot do not match.

const ROOT = resolve(import.meta.dirname, "../../../..");
const SELF = "src/lib/ci/__tests__/no-openai.test.ts";
/** Pictures and films hold no name to read. */
const BINARY = /\.(?:png|jpe?g|webp|avif|gif|ico|svg|mp4|webm|woff2?|pdf)$/i;
/** Notes on what was, which run nothing and which nobody but us reads. */
const HISTORY =
  /^(?:docs\/|\.lovable\/|\.claude\/|AGENTS\.md$|CLAUDE\.md$|roadmap\.md$)/;
/** The migrations up to the change record what ran. */
const LAST_BEFORE = "20261231";
/** Files that must name it, with the reason. */
const MUST_NAME_IT = new Set([
  // Finds a leaked key of that service.
  "scripts/check-secrets.sh",
  // Proves the health check ignores rows logged before the change.
  "scripts/sql-tests/system-health.test.sql",
  // The health check itself: it leaves out the rows the old models logged,
  // by the line production already holds from 20261229150200.
  migrationFile("health_check_every_requested_rule"),
  // Names the crawlers of that company, which may read the site.
  "public/robots.txt",
]);
const NAMES = /open[-_]?ai(?![a-z])|\bgpt-?\d|chatgpt/i;

// Every file of the repository, whatever its folder or its ending, and the
// ones not yet committed. A list of folders left tests/, public/, the settings
// at the root and new migrations out until 31/12/2026.
const files = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard"],
  { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
)
  .split("\n")
  .filter((path) => path && existsSync(join(ROOT, path)))
  .filter((path) => !BINARY.test(path) && !HISTORY.test(path))
  .filter(
    (path) =>
      !path.startsWith("supabase/migrations/") ||
      path.slice("supabase/migrations/".length) > LAST_BEFORE,
  );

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

  it("appears nowhere in the repository but its history", () => {
    expect(files.length).toBeGreaterThan(1500);
    for (const folder of [
      "src/",
      "supabase/functions/",
      "scripts/",
      ".github/",
    ])
      expect(
        files.some((path) => path.startsWith(folder)),
        folder,
      ).toBe(true);
    const hits = files
      .filter((path) => path !== SELF && !MUST_NAME_IT.has(path))
      .flatMap((path) =>
        readFileSync(join(ROOT, path), "utf8")
          .split("\n")
          .flatMap((line, index) =>
            NAMES.test(line) ? [`${path}:${index + 1}`] : [],
          ),
      );
    expect(hits).toEqual([]);
  });

  it("each file that may name it still does", () => {
    expect(
      [...MUST_NAME_IT].filter(
        (path) => !NAMES.test(readFileSync(join(ROOT, path), "utf8")),
      ),
    ).toEqual([]);
  });
});
