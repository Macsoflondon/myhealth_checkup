import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Crux Control must never show 0, an empty list or "all good" when a read
 * failed. supabase-js does not throw: it returns { data, error }. So a file
 * that takes `data` and leaves `error` behind turns a failure into nothing.
 */
const FILES = [
  "src/pages/ControlPage.tsx",
  ...readdirSync("src/pages")
    .filter((file) => /^Admin.*Page\.tsx$/.test(file))
    .map((file) => join("src/pages", file)),
  ...["alerts", "alertDeliveries", "alertRecipients", "auditTrail"].map(
    (name) => `src/api/supabase/${name}.api.ts`,
  ),
  ...["biomarkerAudit", "catalogue", "clinicalSafety", "control"].map(
    (name) => `src/api/supabase/${name}.api.ts`,
  ),
  ...[
    "control-figures",
    "dataSharing",
    "imageCheck",
    "os",
    "priceSync",
    "provider-scores",
  ].map((name) => `src/api/supabase/${name}.api.ts`),
  ...["runLog", "securityScans", "socIncidents", "socWatch"].map(
    (name) => `src/api/supabase/${name}.api.ts`,
  ),
  ...["affiliate", "categoryRules"].map(
    (name) => `src/api/supabase/${name}.api.ts`,
  ),
  ...[
    "src/components/control",
    "src/components/admin",
    "src/components/os",
    "src/hooks/os",
    "src/lib/admin",
  ].flatMap((dir) =>
    readdirSync(dir, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
      .map((file) => join(dir, file)),
  ),
];

/** Who is signed in is not a figure: a missing user is handled as one. */
const NOT_A_READ = /\.auth\.(getUser|getSession)\(/;
const IS_READ = /\.(from|rpc|invoke)\s*(<[^(]*>)?\(/;

const names = (pattern: ts.ObjectBindingPattern): string[] =>
  pattern.elements.map((element) =>
    (element.propertyName ?? element.name).getText(),
  );
const dropsError = (binding: ts.BindingName): boolean =>
  ts.isObjectBindingPattern(binding) &&
  names(binding).includes("data") &&
  !names(binding).includes("error");

function ignoredErrors(source: string): string[] {
  const ast = ts.createSourceFile(
    "file.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const found: string[] = [];
  const report = (node: ts.Node) =>
    found.push(
      `line ${ast.getLineAndCharacterOfPosition(node.getStart()).line + 1}`,
    );
  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && node.initializer) {
      const read = node.initializer.getText();
      if (IS_READ.test(read) && !NOT_A_READ.test(read)) {
        if (dropsError(node.name)) report(node);
        // const [{ data: a }, { data: b }] = await Promise.all([...])
        if (ts.isArrayBindingPattern(node.name))
          for (const element of node.name.elements)
            if (ts.isBindingElement(element) && dropsError(element.name))
              report(element);
      }
    }
    // supabase.from(...).then(({ data }) => ...)
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "then" &&
      IS_READ.test(node.expression.expression.getText())
    )
      for (const argument of node.arguments)
        if (
          (ts.isArrowFunction(argument) || ts.isFunctionExpression(argument)) &&
          argument.parameters[0] &&
          dropsError(argument.parameters[0].name)
        )
          report(argument);
    // await supabase.from(...).update(...) with its answer thrown away
    if (
      ts.isExpressionStatement(node) &&
      ts.isAwaitExpression(node.expression) &&
      /^await (supabase|db)\b/.test(node.expression.getText()) &&
      IS_READ.test(node.expression.getText())
    )
      report(node);
    ts.forEachChild(node, visit);
  };
  visit(ast);
  return found;
}

describe("Crux Control reads", () => {
  it("finds an error that was left behind", () => {
    expect(
      ignoredErrors(`
        const { data } = await supabase.from("a").select("*");
        const { data: rows, error } = await supabase.from("a").select("*");
        const { data: user } = await supabase.auth.getUser();
        const [{ data: a }, { data: b, error: c }] = await Promise.all([
          supabase.from("a").select("*"), supabase.rpc("b")]);
        supabase.from("a").select("*").then(({ data }) => show(data));
        await supabase.from("a").update({ b: 1 }).eq("id", 1);
      `),
    ).toEqual(["line 2", "line 5", "line 7", "line 8"]);
  });

  it.each(FILES)("%s looks at every error", (file) => {
    expect(ignoredErrors(readFileSync(file, "utf8"))).toEqual([]);
  });

  it("puts a failed read in an admin's words, never the database's raw text", () => {
    // toReadError() names an expired sign-in, a refused read and an update
    // that is still being applied. Only a write keeps the database's own
    // sentence, which says why it was refused: these are the writes.
    const WRITES: Record<string, number> = {
      "src/api/supabase/priceSync.api.ts": 1, // requestPriceSync
      "src/api/supabase/affiliate.api.ts": 1, // importAffiliateConversions
      "src/api/supabase/provider-scores.api.ts": 1, // setProviderScoreHidden
      "src/api/supabase/os.api.ts": 2, // savePluginSettings, setPluginSecret
    };
    const raw = /new Error\(\s*\w*[eE]rror\.message\s*\)/g;
    const found = FILES.filter((file) => file.startsWith("src/api/supabase/"))
      .map((file) => [
        file,
        (readFileSync(file, "utf8").match(raw) ?? []).length,
      ])
      .filter(([file, count]) => count !== (WRITES[file as string] ?? 0));
    expect(found).toEqual([]);
  });
});
