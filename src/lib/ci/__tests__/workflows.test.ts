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

  it("sets up one supported Node version, and 22 at the lowest", () => {
    // Under 20 the Supabase client throws at start: it needs the WebSocket
    // that Node has built in from version 22.
    const versions = workflows.flatMap(({ file, code }) =>
      [...code.matchAll(/node-version:\s*"?([^"\s}]+)"?/g)].map(
        (match) => `${file}: ${match[1]}`,
      ),
    );
    expect(versions.length).toBeGreaterThan(5);
    expect(versions.filter((entry) => !entry.endsWith(": 22"))).toEqual([]);
    const without = workflows
      .filter(({ code }) => /setup-bun/.test(code))
      .filter(({ code }) => !/setup-node/.test(code))
      .map(({ file }) => file);
    expect(without).toEqual([]);
  });

  it("installs exactly what bun.lock names, with one version of bun", () => {
    const bun = workflows.flatMap(({ file, code }) =>
      [...code.matchAll(/bun-version:\s*"?([^"\s}]+)"?/g)].map(
        (match) => `${file}: ${match[1]}`,
      ),
    );
    expect(bun.length).toBeGreaterThan(5);
    expect(bun.filter((entry) => !entry.endsWith(": 1.4.4"))).toEqual([]);
    const loose = workflows.flatMap(({ file, code }) =>
      code
        .split("\n")
        .filter((line) =>
          /\b(?:bun|npm|yarn|pnpm) (?:install|ci|i)\b/.test(line),
        )
        .filter((line) => !/bun install --frozen-lockfile/.test(line))
        .map((line) => `${file}: ${line.trim()}`),
    );
    expect(loose).toEqual([]);
    const hashed = workflows.flatMap(({ code }) =>
      [...code.matchAll(/hashFiles\(([^)]*)\)/g)].flatMap((match) =>
        [...match[1]!.matchAll(/'([^']+)'/g)].map((name) => name[1]!),
      ),
    );
    expect(hashed.length).toBeGreaterThan(0);
    expect(hashed.filter((name) => !existsSync(name))).toEqual([]);
  });

  it("Dependabot updates the lockfile the repository has", () => {
    const config = readFileSync(".github/dependabot.yml", "utf8");
    const named = [...config.matchAll(/package-ecosystem:\s*"?([\w-]+)"?/g)]
      .map((match) => match[1])
      .sort();
    expect(existsSync("bun.lock")).toBe(true);
    expect(existsSync("package-lock.json")).toBe(false);
    expect(named).toEqual(["bun", "github-actions"]);
  });

  it("documents name only workflows and scripts that exist", () => {
    // A compliance document pointed at scripts/audit.sh, which always passed.
    const named = readFileSync("docs/CYBER_ESSENTIALS.md", "utf8").matchAll(
      /`((?:scripts|\.github)\/[\w./-]+\.\w+)`/g,
    );
    const paths = [...named].map((match) => match[1]!);
    expect(paths).toContain(".github/workflows/dependency-audit.yml");
    expect(paths.filter((path) => !existsSync(path))).toEqual([]);
  });

  it("points no job at a database that does not exist", () => {
    expect(naming(/placeholder\.supabase\.co/)).toEqual([]);
  });

  it("no step hides its own failure", () => {
    // `test -f x || ls` passes whatever is there. Writing a report file for a
    // later upload is the one allowed use: the check itself is another step.
    const hidden = workflows.flatMap(({ file, code }) =>
      code
        .split("\n")
        .filter((line) =>
          /\|\| *(?:ls|echo|true|exit 0)\b|\|\| *:(?=\s|$)|\bset \+e\b|continue-on-error: *(?!false)/.test(
            line,
          ),
        )
        .filter((line) => !/=\$\(|bun audit --json/.test(line))
        .map((line) => `${file}: ${line.trim()}`),
    );
    expect(hidden).toEqual([]);
  });

  it("gives a secret only to the step that needs it, and the token read access only", () => {
    // A job's own env reaches every step, package installs included. Whether a
    // secret is set may be said there; the secret may not.
    const shared = workflows.flatMap(({ file, code }) =>
      code
        .split("\n")
        .filter((line) => /^ {0,7}\S.*\$\{\{\s*secrets\./.test(line))
        .filter((line) => !/secrets\.\w+ != ''\s*\}\}$/.test(line))
        .map((line) => `${file}: ${line.trim()}`),
    );
    expect(shared).toEqual([]);
    expect(naming(/secrets\.SUPABASE_DB_URL \}\}/)).toEqual([
      "migration-parity.yml",
    ]);
    const loose = workflows
      .filter(({ code }) => !/^permissions:\n {2}contents: read\n/m.test(code))
      .map(({ file }) => file);
    expect(loose).toEqual([]);
    expect(naming(/:\s*write\b|write-all|pull_request_target/)).toEqual([]);
  });

  it("builds main as well as each pull request", () => {
    const build = workflows.find(({ file }) => file === "build-check.yml")!;
    expect(build.code).toMatch(/^ {2}pull_request:/m);
    expect(build.code).toMatch(/^ {2}push:\n {4}branches: \[main\]/m);
  });
});
