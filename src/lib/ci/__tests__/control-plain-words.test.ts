import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";

/**
 * An admin reads plain words in Crux Control, never a table name, a column
 * name or a raw value ("Sets acknowledged=true on every scraper_alerts row").
 * This reads the text a file holds: what stands between tags, and each string
 * that is a sentence. Addresses, class names and column lists are neither.
 */
const FILES = [
  "src/pages/ControlPage.tsx",
  ...readdirSync("src/pages")
    .filter((file) => /^Admin.*Page\.tsx$/.test(file))
    .map((file) => join("src/pages", file)),
  ...[
    "src/components/control",
    "src/components/admin",
    "src/components/os",
    "src/lib/admin",
    "src/hooks/os",
    // What these throw is what an admin reads.
    "src/api/supabase",
  ].flatMap((dir) =>
    readdirSync(dir, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
      .map((file) => join(dir, file)),
  ),
];

/** The names of settings an admin types somewhere else, so they are exact. */
const SETTING_NAMES = /\bencryption_key\b/g;
const RAW_WORD = /\b[a-z]+(?:_[a-z]+)+\b|\b\w+=(?:true|false|null)\b/;
const isSentence = (text: string) => /[A-Z][a-z]*\s+\S/.test(text);

/** A property that is always shown, however short its text. */
const SHOWN =
  /^(title|label|short|subtitle|description|placeholder|aria-label|alt|hint|help|message|summary|heading|emptyText|tooltip)$/;

function shownText(node: ts.Node): string {
  if (ts.isJsxText(node)) return node.text;
  const text = ts.isStringLiteralLike(node)
    ? node.text
    : ts.isTemplateExpression(node)
      ? [
          node.head.text,
          ...node.templateSpans.map((span) => span.literal.text),
        ].join(" … ")
      : "";
  if (!text) return "";
  const label =
    (ts.isPropertyAssignment(node.parent) || ts.isJsxAttribute(node.parent)) &&
    SHOWN.test(node.parent.name.getText());
  return label || isSentence(text) ? text : "";
}

function rawWords(source: string): string[] {
  const ast = ts.createSourceFile(
    "file.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    // What goes to the console is for a developer.
    if (
      ts.isCallExpression(node) &&
      /^(console|logger)\./.test(node.expression.getText())
    )
      return;
    const text = shownText(node);
    const raw = RAW_WORD.exec(text.replace(SETTING_NAMES, ""));
    if (raw) {
      const { line } = ast.getLineAndCharacterOfPosition(node.getStart());
      found.push(`line ${line + 1}: ${raw[0]}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
  return found;
}

it("guard finds a raw word in text and leaves code alone", () => {
  const bad = [
    'const a = "Sets acknowledged=true on every row.";',
    'const a = "Open cron_run_log for this job.";',
    "const a = `Rows in ${table} of admin_activity_log. ${x}`;",
    "const a = <p>Reads user_profiles</p>;",
    "const a = <code>user_profiles</code>;",
    'const a = { description: "scraper_alerts" };',
    'const a = <input placeholder="provider_id" />;',
    'const a = { hint: "rows in scraper_alerts" };',
  ];
  for (const source of bad) expect(rawWords(source), source).toHaveLength(1);
  const good = [
    'db.from("cron_run_log").select("id, job_name");',
    'const a = <p className="grid-cols-[auto_minmax(0,1fr)] gap-x-2" />;',
    'console.error("The admin_activity_log write failed");',
    'const a = "Read from the Vault secret encryption_key.";',
    'const a = "Marks every open alert as resolved.";',
  ];
  for (const source of good) expect(rawWords(source), source).toEqual([]);
});

it("Crux Control shows no table name, column name or raw value", () => {
  const found = FILES.flatMap((file) =>
    rawWords(readFileSync(file, "utf8")).map((where) => `${file} ${where}`),
  );
  expect(found).toEqual([]);
});
