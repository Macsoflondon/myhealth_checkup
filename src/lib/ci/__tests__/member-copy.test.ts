import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Member sign-in, the account pages, the dashboard and the blood test
 * analysis are out of sight while member accounts are closed, so nobody reads
 * their words. They follow the site's prose rules all the same: British
 * spelling, no em dash, no semicolon, no hype.
 */
const FOLDERS = [
  "src/components/auth",
  "src/components/dashboard",
  "src/components/portal",
  "src/components/analysis",
];
const FILES = [
  // Its account lines show only once the health record is switched on.
  "src/components/ai/RecommendationEngine.tsx",
  "src/pages/Auth.tsx",
  "src/pages/BloodTestAnalysisPage.tsx",
  "src/pages/ClientPortal.tsx",
  "src/pages/Dashboard.tsx",
  "src/pages/HealthDashboardPage.tsx",
  "src/pages/MemberAccountsPage.tsx",
  "src/pages/NotificationHistoryPage.tsx",
  "src/pages/OAuthConsent.tsx",
  "src/pages/ResetPassword.tsx",
  "src/hooks/queries/useDashboardData.ts",
  "src/hooks/useEnhancedComparison.ts",
  "src/hooks/useSavedProviders.ts",
];

const FAULTS: [RegExp, string][] = [
  [/—/, "em dash"],
  [/[\p{L}\d)]; ?\p{L}/u, "semicolon"],
  [
    /\b(?:favou?rites?\b(?<!favourites?)|analyz|personaliz|organiz|recogniz|(?:un)?authoriz|customiz|colou?r(?<!colour)\b|center\b|enroll\b|fulfill\b)/i,
    "American spelling",
  ],
  [
    /\b(?:successfully|seamless|effortless|powerful|instant(?:ly)?|unlock|empower|cutting[- ]edge|simply|AI-powered)\b/i,
    "hype or an adverb",
  ],
];

/** Words a person reads: JSX text, and strings that hold a space. */
function shownWords(file: string, source: string): string[] {
  const src = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const words: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) return;
    // Style names, and text for the console.
    if (ts.isJsxAttribute(node) && /class/i.test(node.name.getText(src)))
      return;
    if (
      ts.isCallExpression(node) &&
      /^(?:logger|console)\.|^cn$/.test(node.expression.getText(src))
    )
      return;
    if (ts.isJsxText(node)) words.push(node.text.replace(/\s+/g, " ").trim());
    else if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddleOrTemplateTail(node)
    ) {
      // One word is copy where an attribute or a property shows it.
      const shown =
        ts.isJsxExpression(node.parent) ||
        ((ts.isJsxAttribute(node.parent) ||
          ts.isPropertyAssignment(node.parent)) &&
          /^(?:title|label|description|placeholder|alt|aria-label)$/.test(
            node.parent.name.getText(src),
          ));
      if (shown || /\S\s+\S/.test(node.text)) words.push(node.text.trim());
    }
    ts.forEachChild(node, visit);
  };
  visit(src);
  // Phrases matched against the sign-in server's own answers.
  return words.filter((text) => text && text !== "invalid authorization");
}

const faults = (file: string, source: string) =>
  shownWords(file, source).flatMap((words) =>
    FAULTS.filter(([pattern]) => pattern.test(words)).map(
      ([, name]) => `${file}: ${name}: ${words}`,
    ),
  );

describe("copy on member pages", () => {
  const files = [
    ...FOLDERS.flatMap((dir) =>
      readdirSync(dir)
        .filter((name) => /\.tsx?$/.test(name) && !/\.test\./.test(name))
        .map((name) => join(dir, name).replaceAll("\\", "/")),
    ),
    ...FILES,
  ];

  it("follows the site's prose rules", () => {
    expect(files.length).toBeGreaterThan(25);
    expect(
      files.flatMap((file) => faults(file, readFileSync(file, "utf8"))),
    ).toEqual([]);
  });

  // "—" alone stands for a missing value in a table cell.
  it("no public page or component holds an em dash", () => {
    const shared = ["src/pages", "src/components", "src/data", "src/constants"];
    const all = shared.flatMap((dir) =>
      readdirSync(dir, { recursive: true, encoding: "utf8" })
        .map((name) => join(dir, name).replaceAll("\\", "/"))
        .filter(
          (file) =>
            /\.tsx?$/.test(file) &&
            !/\.test\.|__tests__/.test(file) &&
            // Crux Control, which only an admin reads.
            !/\/(?:Admin[^/]*|ControlPage\.tsx|admin|control|os|security)(?:\/|$)/.test(
              file,
            ),
        ),
    );
    expect(all.length).toBeGreaterThan(250);
    expect(
      all.flatMap((file) =>
        shownWords(file, readFileSync(file, "utf8"))
          .filter((words) => words.includes("—") && words !== "—")
          .map((words) => `${file}: ${words}`),
      ),
    ).toEqual([]);
  });

  it("no public page prints today's date as the day it was updated", () => {
    expect(
      readdirSync("src/pages").filter(
        (name) =>
          name.endsWith(".tsx") &&
          /updated[^<]{0,80}new Date\(\)/is.test(
            readFileSync(join("src/pages", name), "utf8"),
          ),
      ),
    ).toEqual([]);
  });

  // The page once said saved questions were encrypted and could be deleted
  // at any time. It offers no delete, and nothing here can show encryption.
  it("the recommendations page promises nothing about how questions are kept", () => {
    const file = "src/components/ai/RecommendationEngine.tsx";
    expect(
      shownWords(file, readFileSync(file, "utf8")).filter((words) =>
        /encrypt|secure|delet|any ?time|only you/i.test(words),
      ),
    ).toEqual([]);
  });

  it("finds each fault, and leaves code alone", () => {
    const found = faults(
      "example.tsx",
      `const a = <p className="flex; center">Each code works once — then stop</p>;
       toast.success("Removed from favorites list");
       toast.success("Saved to your favourites list");
       toast("Saved successfully now");
       logger.error("Error removing favorite test");
       const b = <p>Read this; then stop</p>;`,
    );
    expect(found.map((line) => line.split(": ")[1])).toEqual([
      "em dash",
      "American spelling",
      "hype or an adverb",
      "semicolon",
    ]);
  });
});
