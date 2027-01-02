import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Crux Control must never show 0, an empty list or "all good" when a read
 * failed. supabase-js does not throw: it returns { data, error }. So a file
 * that takes `data` and leaves `error` behind turns a failure into nothing.
 */
const CONTROL = [
  "src/pages/ControlPage.tsx",
  ...readdirSync("src/pages")
    .filter((file) => /^Admin.*Page\.tsx$/.test(file))
    .map((file) => join("src/pages", file)),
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
/**
 * The API files those import, found and not listed: a typed list left out
 * testMapper.api.ts until 31/12/2026.
 */
const API_DIR = "src/api/supabase";
const apiImports = (file: string): string[] =>
  [
    ...readFileSync(file, "utf8").matchAll(
      /from\s+["'](?:@\/api\/supabase|\.)\/([\w.-]+)["']/g,
    ),
  ]
    .map((match) => `${API_DIR}/${match[1]}.ts`)
    .filter((path) => existsSync(path));
const apiFiles = new Set(
  CONTROL.filter((file) =>
    readFileSync(file, "utf8").includes("@/api/supabase/"),
  ).flatMap(apiImports),
);
for (const file of apiFiles)
  for (const next of apiImports(file)) apiFiles.add(next);
const FILES = [...CONTROL, ...[...apiFiles].sort()];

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

const enclosing = (node: ts.Node): ts.Node => {
  let at = node.parent;
  while (!ts.isFunctionLike(at) && !ts.isSourceFile(at)) at = at.parent;
  return at;
};
/** An answer kept whole, whose data is used and whose error is not. */
const readsDataAlone = (scope: ts.Node, name: string): boolean => {
  const text = scope.getText();
  // Handed on whole, the answer takes its error with it.
  return (
    new RegExp(`\\b${name}\\s*\\??\\.data\\b`).test(text) &&
    !new RegExp(`\\b${name}\\s*\\??\\.error\\b|[(,]\\s*${name}\\s*[,)]`).test(
      text.replace(new RegExp(`\\(\\s*${name}\\s*\\)\\s*=>`, "g"), ""),
    )
  );
};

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
    // (await supabase.from(...).select()).data
    if (
      ts.isPropertyAccessExpression(node) &&
      node.name.text === "data" &&
      ts.isParenthesizedExpression(node.expression) &&
      ts.isAwaitExpression(node.expression.expression) &&
      IS_READ.test(node.expression.getText()) &&
      !NOT_A_READ.test(node.expression.getText())
    )
      report(node);
    if (ts.isVariableDeclaration(node) && node.initializer) {
      const read = node.initializer.getText();
      if (IS_READ.test(read) && !NOT_A_READ.test(read)) {
        if (dropsError(node.name)) report(node);
        // const answer = await supabase.from(...); show(answer.data)
        if (
          ts.isIdentifier(node.name) &&
          ts.isAwaitExpression(node.initializer) &&
          readsDataAlone(enclosing(node), node.name.text)
        )
          report(node);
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
          (dropsError(argument.parameters[0].name) ||
            (ts.isIdentifier(argument.parameters[0].name) &&
              readsDataAlone(argument, argument.parameters[0].name.text)))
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
        function f() { const r = await supabase.from("a").select(); return r.data; }
        function g() { const r = await supabase.from("a").select(); if (r.error) throw r.error; return r.data; }
        function h() { return (await supabase.from("a").select()).data; }
        supabase.from("a").select().then((r) => r.data ?? []);
      `),
    ).toEqual([
      "line 2",
      "line 5",
      "line 7",
      "line 8",
      "line 9",
      "line 11",
      "line 12",
    ]);
  });

  it.each(FILES)("%s looks at every error", (file) => {
    expect(ignoredErrors(readFileSync(file, "utf8"))).toEqual([]);
  });

  // edgeInvoke's message starts with the function's name and its status.
  it("prints no error's message as it came", () => {
    const raw = /\berr(?:or)?\.message\b|\be\.message\b/;
    const allowed = [
      // The sign-in service's own sentence, before the dashboard opens.
      "src/components/admin/AdminMFAGuard.tsx",
      // A failed fetch of the site's own files, not of a function.
      "src/components/admin/SeoStatusDashboard.tsx",
    ];
    expect(
      FILES.filter(
        (file) => file.endsWith(".tsx") && !allowed.includes(file),
      ).flatMap((file) =>
        readFileSync(file, "utf8")
          .split("\n")
          .filter((line) => raw.test(line))
          .map((line) => `${file}: ${line.trim()}`),
      ),
    ).toEqual([]);
  });

  // An action reads every key under "control" again. A key outside it keeps
  // old rows on screen.
  it("keeps every read under one key", () => {
    const outside =
      /(?:queryKey:\s*|_KEY(?::[^=]+)?\s*=\s*)\[\s*["'](?!control["'])/;
    expect(outside.test('queryKey: ["soc-watch", days]')).toBe(true);
    expect(outside.test('const A_KEY = ["control", "a"]')).toBe(false);
    expect(
      FILES.filter((file) => outside.test(readFileSync(file, "utf8"))),
    ).toEqual([]);
  });

  it("puts a failure in an admin's words, never the database's raw text", () => {
    const raw = /new Error\([^;]*?\b\w*[eE]rror\??\.message\b/;
    expect(
      FILES.filter((file) => file.startsWith("src/api/supabase/")).filter(
        (file) => raw.test(readFileSync(file, "utf8")),
      ),
    ).toEqual([]);
  });
});

/**
 * A refused change must not tell an admin that a read was refused, nor the
 * other way round: they would look for the fault in the wrong place. Each
 * database function is named here as one or the other.
 */
const WRITING_FUNCTIONS = [
  "admin_acknowledge_alert",
  "admin_change_incident",
  "admin_erase_complaint",
  "admin_erase_person",
  "admin_request_price_sync",
  "admin_set_provider_score_hidden",
  "import_affiliate_conversions",
  "os_set_plugin_secret",
];
const READING_FUNCTIONS = [
  "admin_alert_recipient_addresses",
  // Marks complaints as seen, but what the admin asked for is the list.
  "admin_consumer_complaints",
  "admin_cron_overview",
  "admin_function_stats",
  // Leaves a line in the change log, but what the admin asked for is the count.
  "admin_person_data",
  "admin_price_sync_status",
  "admin_provider_accreditations",
  "admin_provider_scores",
  "admin_soc_incident_counts",
  "admin_test_mapper_counts",
  "affiliate_performance",
  "get_biomarker_validation_issues",
  "mcp_web_vitals_summary",
  "os_clicks_summary",
  "os_plugin_last_runs",
  "os_plugin_secret_status",
  "os_revenue_summary",
];
/** A line of history that failed to be written goes to the console only. */
const HISTORY_LINES = ["logEvent", "logFreeze", "logRefusedChange"];

const functionName = (node: ts.Node): string => {
  const parent = node.parent;
  if (ts.isFunctionDeclaration(node)) return node.name?.text ?? "";
  return parent && ts.isVariableDeclaration(parent)
    ? parent.name.getText()
    : "";
};

/** Calls whose failure is worded as the other kind, or is not worded at all. */
function wronglyWorded(source: string): string[] {
  const ast = ts.createSourceFile(
    "file.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const found: string[] = [];
  const visit = (node: ts.Node, around: ts.Node | null): void => {
    const here =
      ts.isFunctionDeclaration(node) ||
      ts.isArrowFunction(node) ||
      ts.isFunctionExpression(node)
        ? node
        : around;
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      here
    ) {
      const method = node.expression.name.text;
      const chain = node.expression.expression.getText();
      const rpc =
        method === "rpc" &&
        node.arguments[0] &&
        ts.isStringLiteral(node.arguments[0])
          ? node.arguments[0].text
          : null;
      const change =
        rpc !== null
          ? WRITING_FUNCTIONS.includes(rpc)
          : ["insert", "update", "upsert", "delete"].includes(method) &&
            /\.from\(/.test(chain);
      const read = rpc !== null && READING_FUNCTIONS.includes(rpc);
      const body = here.getText();
      const name = functionName(here);
      if (rpc !== null && !change && !read) found.push(`${rpc} is not listed`);
      if (
        change &&
        !HISTORY_LINES.includes(name) &&
        (!/\btoWriteError\(/.test(body) || /\btoReadError\(/.test(body))
      )
        found.push(`${rpc ?? method} is a change`);
      if (read && /\btoWriteError\(/.test(body)) found.push(`${rpc} is a read`);
    }
    ts.forEachChild(node, (child) => visit(child, here));
  };
  visit(ast, null);
  return found;
}

describe("Crux Control changes", () => {
  it("finds a change that reports itself as a read", () => {
    expect(
      wronglyWorded(`
        async function a() {
          const { error } = await supabase.from("x").update({ b: 1 }).eq("id", 1);
          if (error) throw toReadError(error);
        }
        async function b() {
          const { error } = await supabase.rpc("os_set_plugin_secret", {});
          return { error };
        }
        const c = async () => {
          const { error } = await supabase.from("x").insert({});
          if (error) throw toWriteError(error);
        };
        async function d() {
          const { data, error } = await supabase.rpc("os_clicks_summary");
          if (error) throw toWriteError(error);
        }
        async function e() { await supabase.rpc("something_new"); }
        function f() { set.delete("x"); }
      `),
    ).toEqual([
      "update is a change",
      "os_set_plugin_secret is a change",
      "os_clicks_summary is a read",
      "something_new is not listed",
    ]);
  });

  // The server functions run without a screen: their caller words the answer.
  it.each(
    FILES.filter(
      (file) => !/\.(server|functions)\.ts$|require-admin-mfa/.test(file),
    ),
  )("%s words each failure by what was asked", (file) => {
    expect(wronglyWorded(readFileSync(file, "utf8"))).toEqual([]);
  });
});
