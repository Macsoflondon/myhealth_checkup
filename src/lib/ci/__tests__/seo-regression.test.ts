import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

/** scripts/seo-regression.mjs, run on small folders with one fault each. */
const SCRIPT = join(process.cwd(), "scripts/seo-regression.mjs");
const SITE = "https://myhealthcheckup.co.uk";
const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

const sitemap = (...paths: string[]) =>
  paths.map((path) => `<loc>${SITE}${path}</loc>`).join("\n");
const GOOD: Record<string, string> = {
  ".cache/sitemap.xml": sitemap(
    "/",
    "/provider/randox",
    "/provider/randox/tests/1",
  ),
  "src/routes/__root.tsx": '"og:type" "og:site_name" "application/ld+json"',
  "src/routes/provider.$providerId.index.tsx": "buildProviderHead()",
  "src/routes/provider.$providerId.tests.$testId.tsx": "buildTestHead()",
  // Host names in a list, and tests, are not addresses the site writes.
  "src/hosts.ts": 'export const HOSTS = ["www.myhealthcheckup.co.uk"];',
  "src/hosts.test.ts": 'const old = "https://www.myhealthcheckup.co.uk/";',
};

function check(changes: Record<string, string> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "seo-regression-"));
  made.push(dir);
  for (const [name, text] of Object.entries({ ...GOOD, ...changes })) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  const run = spawnSync("node", [SCRIPT], { cwd: dir, encoding: "utf8" });
  return { code: run.status, output: run.stdout + run.stderr };
}

describe("seo regression check", () => {
  it("passes a good site without a warning", () => {
    const { code, output } = check();
    expect(output).not.toContain("⚠");
    expect(code).toBe(0);
  });

  it.each([
    [
      "an address on the www host",
      { "src/link.ts": 'const a = "https://www.myhealthcheckup.co.uk/faqs";' },
      "src/link.ts writes an address on www",
    ],
    [
      "a www address in the sitemap",
      {
        ".cache/sitemap.xml": `${GOOD[".cache/sitemap.xml"]}<loc>https://www.myhealthcheckup.co.uk/</loc>`,
      },
      "www. URLs",
    ],
    [
      "a duplicate address",
      { ".cache/sitemap.xml": `${GOOD[".cache/sitemap.xml"]}${sitemap("/")}` },
      "duplicate",
    ],
    [
      "a sitemap without test pages",
      { ".cache/sitemap.xml": sitemap("/", "/provider/randox") },
      "no /provider/:id/tests/:testId",
    ],
    [
      "a page without the shared head",
      { "src/routes/provider.$providerId.index.tsx": "" },
      "buildProviderHead",
    ],
  ])("fails on %s", (_name, changes, message) => {
    const { code, output } = check(changes);
    expect(output).toContain(message);
    expect(code).toBe(1);
  });

  it("only warns when the database was out of reach", () => {
    const { code, output } = check({
      ".cache/sitemap.xml": `${sitemap("/")}<!-- dynamic-routes: unavailable at build time -->`,
    });
    expect(output).toContain("⚠");
    expect(code).toBe(0);
  });
});
