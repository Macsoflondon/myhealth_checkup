import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Holds the GitHub workflows to the repository they run in. The review of
 * 30/12/2026 found a deploy job that had failed on every push for a month,
 * steps that could not fail, and jobs that installed other versions than the
 * ones in bun.lock.
 */
const DIR = ".github/workflows";
const workflows = readdirSync(DIR)
  .filter((file) => /\.ya?ml$/.test(file))
  .map((file) => {
    const text = readFileSync(join(DIR, file), "utf8");
    // What GitHub acts on, without the comments.
    return { file, text, code: text.replace(/^\s*#.*$/gm, "") };
  });
const naming = (pattern: RegExp) =>
  workflows.filter(({ code }) => pattern.test(code)).map(({ file }) => file);

describe("GitHub workflows", () => {
  it("finds the workflows", () => {
    expect(workflows.length).toBeGreaterThan(5);
  });

  it("none publishes the site: Lovable does", () => {
    // `.output/public` has no HTML file, so a static publish is a site where
    // every page is a 404.
    expect(naming(/wrangler|pages deploy|vercel|CLOUDFLARE_/i)).toEqual([]);
  });

  it("names only scripts and workflows that exist", () => {
    const missing = workflows.flatMap(({ file, text }) =>
      [
        ...text.matchAll(
          /(?:scripts|tests|supabase|src|\.github)\/[\w./-]+\.(?:mjs|sh|ts|tsx|sql|yml|py)\b/g,
        ),
        ...text.matchAll(/(?<=^\s*#.*)\b[\w-]+\.yml\b/gm),
      ]
        .map(([path]) => (path.includes("/") ? path : `${DIR}/${path}`))
        .filter((path) => !existsSync(path))
        .map((path) => `${file}: ${path}`),
    );
    expect(missing).toEqual([]);
  });

  it("builds main as well as each pull request", () => {
    const build = workflows.find(({ file }) => file === "build-check.yml")!;
    expect(build.code).toMatch(/^ {2}pull_request:/m);
    expect(build.code).toMatch(/^ {2}push:\n {4}branches: \[main\]/m);
  });
});
