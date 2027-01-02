import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { AI_TOOL_COMPANY } from "@/lib/ai/ai-consent";

/**
 * Keeps the browser tests running and true. Until 30/12/2026 the workflow
 * named 2 of 15 specs. The other 13 went stale unseen: one looked for a page
 * element that was gone, another for behaviour that had been changed.
 */
const DIR = "tests/e2e";
const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (/^(node_modules|\..*|dist)$/.test(entry.name)) return [];
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
const specs = walk(DIR)
  .filter((file) => file.endsWith(".spec.ts"))
  .map((file) => ({ file, text: readFileSync(file, "utf8") }));

/**
 * What follows, to the end of its test, each assertion that a read had not
 * failed. A use inside a condition stops no test, so it is left out.
 */
function afterAFailedRead(text: string): string[] {
  const found: string[] = [];
  const mark = "x-mhc-degraded";
  for (
    let at = text.indexOf(mark);
    at !== -1;
    at = text.indexOf(mark, at + 1)
  ) {
    const statement = text.slice(
      Math.max(
        text.lastIndexOf(";", at),
        text.lastIndexOf("{", at),
        text.lastIndexOf("}", at),
      ) + 1,
      at,
    );
    if (!/\bexpect\(/.test(statement)) continue;
    found.push(text.slice(at + mark.length).split(/^ {2}\}\);$/m)[0]!);
  }
  return found;
}

const routes = walk("src/routes")
  .map((file) => relative("src/routes", file).replace(/\.tsx?$/, ""))
  .filter((name) => !name.startsWith("__root"))
  .map((name) =>
    name
      .split(".")
      .filter((segment) => segment !== "index")
      .map((segment) =>
        segment.startsWith("$")
          ? "[^/]+"
          : segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      )
      .join("/"),
  )
  .map((body) => new RegExp(`^/${body}$`));

describe("browser tests", () => {
  it("are all in the folder Playwright reads", () => {
    expect(specs.length).toBeGreaterThan(8);
    const playwright = walk(".")
      .filter((file) => /\.(spec|test)\.tsx?$/.test(file))
      .filter((file) => !file.startsWith(`${DIR}/`))
      .filter((file) =>
        /from "@playwright\/test"/.test(readFileSync(file, "utf8")),
      )
      // This file names the package in the line above.
      .filter((file) => !file.endsWith("browser-tests.test.ts"));
    expect(playwright).toEqual([]);
    expect(readFileSync("playwright.config.ts", "utf8")).toContain(
      `testDir: "./${DIR}"`,
    );
  });

  it("all run on each pull request, on both screens", () => {
    const workflow = readFileSync(".github/workflows/e2e.yml", "utf8");
    expect(workflow).toMatch(/^ {2}pull_request:/m);
    expect(workflow).toMatch(
      /bunx playwright test --project=\$\{\{ matrix\.project \}\}$/m,
    );
    const config = readFileSync("playwright.config.ts", "utf8");
    const projects = [...config.matchAll(/^ {6}name: "([\w-]+)"/gm)].map(
      (match) => match[1],
    );
    expect(projects.length).toBeGreaterThan(1);
    expect(workflow).toContain(`project: [${projects.join(", ")}]`);
  });

  it("do not ask whether the page scrolls sideways: it cannot", () => {
    // With both clipped, scrollWidth stays at the screen's width whatever
    // sticks out, so such a check always passes. cutOff() measures instead.
    expect(readFileSync("src/styles.css", "utf8")).toMatch(
      /^html,\nbody \{\n {2}overflow-x: clip;/m,
    );
    const empty = specs
      .filter(({ text }) => /scrollWidth|scrollW\b/.test(text))
      .map(({ file }) => file);
    expect(empty).toEqual([]);
  });

  it("ask whether a read failed after everything else", () => {
    // Before a merge that adds a column, every page that reads it says so and
    // the test stops there. Asked first, it hid what else was wrong: on
    // 01/01/2027 fifteen pages were checked for little but this.
    const asking = specs.flatMap(({ file, text }) =>
      afterAFailedRead(text).map((rest) => ({ file, rest })),
    );
    expect(asking.length).toBeGreaterThan(1);
    expect(asking.filter(({ rest }) => /\bexpect\(/.test(rest))).toEqual([]);
    // A test that stops at the failed read, with more to check after it.
    expect(
      afterAFailedRead(
        'expect(r.headers()["x-mhc-degraded"]).toBeUndefined();\n    expect(title).toBe("a");\n  });',
      ).join(),
    ).toContain("expect(title)");
    // A link checker that notes the page and goes on hides nothing, so its
    // one verdict may come after (cta-routing.spec.ts, 01/01/2027).
    expect(
      afterAFailedRead(
        'if (r.headers()["x-mhc-degraded"]) broken.push(href);\n    expect(broken).toEqual([]);\n  });',
      ),
    ).toEqual([]);
  });

  it("do not take an error page for the page they ask about", () => {
    // "/tests/thyroid never blanks" passed on GitHub while the address
    // answered 500: the error page has a heading, which stayed.
    const smoke = specs.find(({ file }) =>
      file.endsWith("render-smoke.spec.ts"),
    );
    const blank = smoke!.text.split("never blanks after")[1]!;
    expect(blank.split(/^ {2}\}\);$/m)[0]).toContain(
      "expect(response?.status()",
    );
  });

  it("name only test ids the site has", () => {
    const source = walk("src")
      .filter((file) => /\.tsx$/.test(file) && !/\.test\./.test(file))
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    const missing = specs.flatMap(({ file, text }) =>
      [...text.matchAll(/(?:getByTestId\(|data-testid=)["']([\w-]+)["']/g)]
        .map((match) => match[1]!)
        .filter((id) => !source.includes(`data-testid="${id}"`))
        .map((id) => `${file}: ${id}`),
    );
    expect(missing).toEqual([]);
  });

  it("open only addresses the site has", () => {
    const missing = specs.flatMap(({ file, text }) =>
      // Quoted paths on a line of their own, in a list, or passed to goto.
      [
        ...text.matchAll(
          /(?<=[[(\s:])(?:"(\/[^"\s]*)"|`(\/[^`\s]*)`)(?=[\],);\s])/g,
        ),
      ]
        // A gap filled at run time stands for one part of the address, and
        // what follows "?" or "#" is not part of it.
        .map((match) => (match[1] ?? match[2]!).replace(/\$\{[^}]*\}/g, "x"))
        .map((path) => path.replace(/[?#].*$/, "").replace(/(.)\/$/, "$1"))
        .filter((path) => path !== "/" && !path.startsWith("/x"))
        .filter((path) => !routes.some((route) => route.test(path)))
        .map((path) => `${file}: ${path}`),
    );
    expect(missing).toEqual([]);
    expect(existsSync("src/routes/index.tsx")).toBe(true);
  });

  it("know every sentence a failed page or list shows", () => {
    // Read from the helper's text: the file itself imports Playwright.
    const helper = readFileSync(`${DIR}/helpers/page-works.ts`, "utf8");
    const pattern = /FAILED =\s*\/(.+)\/i;/.exec(helper)?.[1];
    expect(pattern).toBeTruthy();
    const failed = new RegExp(pattern!, "i");
    const message = /<ReadFailed\b[^>]*?\bmessage="([^"]+)"/g;
    const said = walk("src")
      .filter((file) => /\.tsx$/.test(file) && !/\.test\./.test(file))
      .flatMap((file) =>
        [...readFileSync(file, "utf8").matchAll(message)].map((m) => m[1]!),
      );
    expect(said.length).toBeGreaterThan(7);
    // The pages that stand in for one that failed, whose words are typed.
    for (const file of [
      "src/routes/__root.tsx",
      "src/lib/error-page.ts",
      "src/components/common/catalogue-route-status.tsx",
      "src/components/common/ErrorBoundary.tsx",
    ])
      expect(failed.test(readFileSync(file, "utf8")), file).toBe(true);
    expect(said.filter((words) => !failed.test(words))).toEqual([]);
  });

  it("none is switched off, and none runs alone", () => {
    // A skip that names a screen is a choice. A bare one hides a stale test.
    const OFF =
      /\b(?:test|describe)\.(?:only|fixme|fail)\b|\b(?:test|describe)\.skip\(\s*(?:["'`)]|true\b)/;
    for (const off of ['test.skip("x", f)', "test.skip()", "test.only("])
      expect(OFF.test(off), off).toBe(true);
    expect(
      specs.filter(({ text }) => OFF.test(text)).map(({ file }) => file),
    ).toEqual([]);
  });

  it("never let a call reach a function on the live project", () => {
    // helpers/test.ts answers every function call. A spec that takes `test`
    // from Playwright itself would go round it.
    for (const { file, text } of specs) {
      expect(text, file).toMatch(/from "\.\/helpers\/test"/);
      expect(text, file).not.toContain('from "@playwright/test"');
      // The site adds the region to a function's address, so a pattern that
      // stops at the function's name matches nothing. Until 31/12/2026 the
      // recommendation spec's calls went to the live function that way.
      for (const [, name] of text.matchAll(/"\*\*\/functions\/v1\/([^"]+)"/g))
        expect(name, file).toMatch(/\*$/);
    }
    expect(readFileSync(`${DIR}/helpers/test.ts`, "utf8")).toContain(
      'context.route("**/functions/v1/**"',
    );
  });

  it("agree before an AI tool sends, and prove it sends nothing without", () => {
    // The consent box arrived on 01/01/2027 and the recommendation spec did
    // not tick it, so its button stayed off and both tests failed. On a pull
    // request that failure was listed under "needs the migrations", because
    // the page had also read a column the live database lacked, and the run
    // stayed green. Only a run on a database with the migrations showed it.
    const tools = Object.keys(AI_TOOL_COMPANY);
    const answering = specs.filter(({ text }) =>
      tools.some((tool) => text.includes(`functions/v1/${tool}`)),
    );
    expect(answering.map(({ file }) => file)).toContain(
      `${DIR}/recommendation-engine.spec.ts`,
    );
    for (const { file, text } of answering) {
      expect(text, file).toContain("I agree that you can send");
      expect(text, file).toContain("toHaveLength(0)");
    }
  });
});
