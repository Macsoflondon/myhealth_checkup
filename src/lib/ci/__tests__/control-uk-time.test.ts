import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Crux Control says "All times are UK time" on every tab. That holds only if
 * nothing in it formats a date in the browser's own zone, so dates go through
 * src/lib/os/format.ts. toLocaleString on a number is fine.
 */
const ROOTS = [
  "src/components/control",
  "src/components/admin",
  "src/components/os",
  "src/lib/admin",
  "src/lib/os",
  "src/hooks/os",
];
const FILES = [
  "src/pages/ControlPage.tsx",
  "src/lib/socWatchUtils.ts",
  ...readdirSync("src/pages")
    .filter((f) => /^Admin.*Page\.tsx$/.test(f))
    .map((f) => join("src/pages", f)),
  ...ROOTS.flatMap((dir) =>
    readdirSync(dir, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
      .map((f) => join(dir, f)),
  ),
];

const ALWAYS_LOCAL = new Set([
  "toLocaleDateString",
  "toLocaleTimeString",
  "toDateString",
  "toTimeString",
  "getHours",
  "getMinutes",
  "getDate",
  "getDay",
  "getMonth",
  "getFullYear",
]);

function browserTimeCalls(source: string): string[] {
  const ast = ts.createSourceFile(
    "file.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const found: string[] = [];
  const isDate = (node: ts.Expression): boolean =>
    ts.isNewExpression(node) && node.expression.getText(ast) === "Date";
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression)
    ) {
      const { name, expression } = node.expression;
      if (
        ALWAYS_LOCAL.has(name.text) ||
        (name.text === "toLocaleString" && isDate(expression))
      )
        found.push(node.getText(ast));
    }
    if (
      (ts.isNewExpression(node) || ts.isCallExpression(node)) &&
      node.expression.getText(ast) === "Intl.DateTimeFormat" &&
      !/timeZone/.test(node.getText(ast))
    )
      found.push(node.getText(ast));
    ts.forEachChild(node, visit);
  };
  visit(ast);
  return found;
}

describe("Crux Control shows UK time", () => {
  it("spots a date formatted in the browser's zone", () => {
    expect(
      browserTimeCalls('new Date(x).toLocaleString("en-GB")'),
    ).toHaveLength(1);
    expect(browserTimeCalls("new Date(x).toLocaleDateString()")).toHaveLength(
      1,
    );
    expect(
      browserTimeCalls('new Intl.DateTimeFormat("en-GB", { day: "numeric" })'),
    ).toHaveLength(1);
    expect(browserTimeCalls('rows.length.toLocaleString("en-GB")')).toEqual([]);
  });

  it.each(FILES)("%s", (file) => {
    expect(browserTimeCalls(readFileSync(file, "utf8"))).toEqual([]);
  });

  it("says so on every tab", () => {
    expect(readFileSync("src/pages/ControlPage.tsx", "utf8")).toContain(
      "All times are UK time.",
    );
  });
});
