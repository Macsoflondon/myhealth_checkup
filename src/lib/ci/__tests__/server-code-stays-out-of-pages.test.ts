import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

/**
 * A page imports the file that declares a server function, so the browser
 * loads that file too. The build empties the `.handler(...)` for the browser
 * and refuses any other import of server code. /contact answered its error
 * box to every visitor on 31/12/2026: an exported function beside the handler
 * imported the shared rate limit.
 */
const SERVER_ONLY = /\/server\/|\.server(?:\.ts)?$/;

function serverImportsOutsideHandlers(source: string): string[] {
  const file = ts.createSourceFile("x.tsx", source, ts.ScriptTarget.Latest);
  const found: string[] = [];
  // Names a plain import brings in. The build drops such an import when only
  // handlers use its names.
  const imported = new Map<string, string>();
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const from = (statement.moduleSpecifier as ts.StringLiteral).text;
    const clause = statement.importClause;
    if (!SERVER_ONLY.test(from) || clause?.isTypeOnly) continue;
    if (!clause) found.push(from);
    if (clause?.name) imported.set(clause.name.text, from);
    const names = clause?.namedBindings;
    if (names && ts.isNamespaceImport(names))
      imported.set(names.name.text, from);
    if (names && ts.isNamedImports(names))
      for (const name of names.elements)
        if (!name.isTypeOnly) imported.set(name.name.text, from);
  }
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isTypeNode(node)) return;
    if (ts.isIdentifier(node) && imported.has(node.text))
      found.push(imported.get(node.text)!);
    if (ts.isCallExpression(node)) {
      const [first] = node.arguments;
      if (
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        first &&
        ts.isStringLiteralLike(first) &&
        SERVER_ONLY.test(first.text)
      )
        found.push(first.text);
      if (
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === "handler"
      ) {
        visit(node.expression.expression);
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

const files = (readdirSync("src", { recursive: true }) as string[])
  .filter((name) => /\.tsx?$/.test(name) && !/\.(test|spec)\./.test(name))
  .map((name) => join("src", name))
  .filter((name) => /\bcreateServerFn\(/.test(readFileSync(name, "utf8")));

describe("files that declare a server function", () => {
  it("finds them", () => expect(files.length).toBeGreaterThan(5));

  it.each(files)("%s imports server code only inside a handler", (name) => {
    expect(serverImportsOutsideHandlers(readFileSync(name, "utf8"))).toEqual(
      [],
    );
  });

  it("sees an import beside the handler, and allows one inside it", () => {
    const load = `const { a } = await import("@/lib/server/a");`;
    expect(
      serverImportsOutsideHandlers(`export async function run() { ${load} }`),
    ).toEqual(["@/lib/server/a"]);
    const plain = `import { b } from "./b.server";`;
    expect(
      serverImportsOutsideHandlers(`${plain} export const c = () => b();`),
    ).toEqual(["./b.server"]);
    expect(
      serverImportsOutsideHandlers(
        `${plain} export const f = createServerFn().handler(() => b());`,
      ),
    ).toEqual([]);
    expect(
      serverImportsOutsideHandlers(
        `export const f = createServerFn().handler(async () => { ${load} });`,
      ),
    ).toEqual([]);
  });
});
