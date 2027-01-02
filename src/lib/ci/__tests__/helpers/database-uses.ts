import ts from "typescript";

/**
 * Every column, function argument, storage bucket and edge function a source
 * file names, read from its syntax tree. A name worked out at run time cannot
 * be read here and is left out.
 */
export interface ColumnUse {
  line: number;
  table: string;
  /** The method that names it: select, eq, or, insert and so on. */
  method: string;
  column: string;
}
export interface DatabaseUses {
  columns: ColumnUse[];
  args: { line: number; fn: string; arg: string }[];
  /** A select of every column. */
  stars: { line: number; table: string }[];
  buckets: { line: number; name: string }[];
  invokes: { line: number; name: string }[];
}

/** Methods whose first argument is a column. */
const BY_COLUMN = new Set(
  (
    "order eq neq gt gte lt lte in is like ilike contains containedBy overlaps " +
    "not filter textSearch likeAllOf likeAnyOf ilikeAllOf ilikeAnyOf"
  ).split(" "),
);
const WRITES = new Set(["insert", "update", "upsert"]);
const OPERATOR =
  "eq|neq|gt|gte|lt|lte|like|ilike|match|imatch|is|in|cs|cd|ov|fts|plfts|phfts|wfts";

/** Splits on commas that stand outside brackets. */
function topLevel(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < list.length; i++) {
    if (list[i] === "(") depth++;
    else if (list[i] === ")") depth--;
    else if (list[i] === "," && depth === 0) {
      parts.push(list.slice(from, i));
      from = i + 1;
    }
  }
  return [...parts, list.slice(from)].map((s) => s.trim()).filter(Boolean);
}

/** The columns of a select list, each with the table it belongs to. */
export function selectedColumns(
  table: string,
  list: string,
): { table: string; column: string }[] {
  return topLevel(list).flatMap((part) => {
    // A joined table: "alias:table!hint(columns)". A computed "count()" of a
    // column has empty brackets and names no table.
    const joined = /^(?:[\w]+:)?([a-z_0-9]+)(?:![\w]+)*\(([\s\S]*)\)$/.exec(
      part,
    );
    if (joined) return selectedColumns(joined[1]!, joined[2]!);
    const column = part
      // "alias:column", not the "::" of a cast
      .replace(/^[\w]+:(?!:)/, "")
      .replace(/::[\s\S]*$/, "")
      .replace(/->[\s\S]*$/, "")
      .replace(/\.(?:count|sum|avg|min|max)\(\)$/, "")
      .trim();
    return /^[A-Za-z_][\w]*$/.test(column) && column !== "count"
      ? [{ table, column }]
      : [];
  });
}

/** The columns of an `or` filter, such as "a.eq.1,and(b.gt.2,c.is.null)". */
export const filteredColumns = (filter: string): string[] =>
  [
    ...filter.matchAll(
      new RegExp(
        `(?:^|[,(])\\s*([a-z_0-9]+)\\.(?:not\\.)?(?:${OPERATOR})[.(]`,
        "g",
      ),
    ),
  ].map((match) => match[1]!);

/** Text constants of a program, by name: `const COLUMNS = "a, b"`. */
export type Constants = ReadonlyMap<string, string>;

const parse = (file: string, source: string) =>
  ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );

/** Text a node stands for: a literal, joined literals or a known constant. */
function textOf(node: ts.Node | undefined, known: Constants): string | null {
  if (!node) return null;
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node))
    return textOf(node.expression, known);
  if (ts.isIdentifier(node)) return known.get(node.text) ?? null;
  if (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.PlusToken
  ) {
    const [left, right] = [textOf(node.left, known), textOf(node.right, known)];
    return left === null || right === null ? null : left + right;
  }
  if (ts.isTemplateExpression(node)) {
    let text = node.head.text;
    for (const span of node.templateSpans) {
      const value = textOf(span.expression, known);
      if (value === null) return null;
      text += value + span.literal.text;
    }
    return text;
  }
  return null;
}

/** What is certain of a filter built at run time: gaps become "x". */
function filterText(node: ts.Node | undefined, known: Constants): string {
  if (!node) return "";
  const whole = textOf(node, known);
  if (whole !== null) return whole;
  if (ts.isTemplateExpression(node))
    return (
      node.head.text +
      node.templateSpans
        .map(
          (span) => (textOf(span.expression, known) ?? "x") + span.literal.text,
        )
        .join("")
    );
  // [`a.ilike.${x}`, "b.is.null"].join(",")
  if (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    node.expression.name.text === "join" &&
    ts.isArrayLiteralExpression(node.expression.expression)
  )
    return node.expression.expression.elements
      .map((element) => filterText(element, known))
      .join(",");
  return "";
}

/** The constants a file declares. A name declared twice is not trusted. */
export function constantsIn(file: string, source: string): Map<string, string> {
  const found = new Map<string, string>();
  const twice = new Set<string>();
  const src = parse(file, source);
  // Twice through, so a constant built from a later one is read too.
  for (const round of [1, 2]) {
    const visit = (node: ts.Node): void => {
      if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.initializer
      ) {
        const text = textOf(node.initializer, found);
        const name = node.name.text;
        if (round === 1 && found.has(name) && found.get(name) !== text)
          twice.add(name);
        else if (text !== null) found.set(name, text);
      }
      ts.forEachChild(node, visit);
    };
    visit(src);
  }
  for (const name of twice) found.delete(name);
  return found;
}

/** The names an insert or update writes, from object literals. */
function writtenColumns(node: ts.Node | undefined): string[] {
  if (!node) return [];
  if (ts.isArrayLiteralExpression(node))
    return node.elements.flatMap((element) => writtenColumns(element));
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node))
    return writtenColumns(node.expression);
  if (!ts.isObjectLiteralExpression(node)) return [];
  return node.properties.flatMap((property) =>
    (ts.isPropertyAssignment(property) ||
      ts.isShorthandPropertyAssignment(property)) &&
    (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))
      ? [property.name.text]
      : [],
  );
}

export function databaseUses(
  file: string,
  source: string,
  shared: Constants = new Map(),
): DatabaseUses {
  const src = parse(file, source);
  const known = new Map([...shared, ...constantsIn(file, source)]);
  const uses: DatabaseUses = {
    columns: [],
    args: [],
    stars: [],
    buckets: [],
    invokes: [],
  };
  const lineOf = (node: ts.Node) =>
    src.getLineAndCharacterOfPosition(node.getStart(src)).line + 1;

  /** The table a chain reads, following `query` back to where it was made. */
  const variables = new Map<ts.Node, Map<string, string>>();
  const scopeOf = (node: ts.Node): ts.Node => {
    let at = node.parent;
    while (at && !ts.isFunctionLike(at) && !ts.isSourceFile(at)) at = at.parent;
    return at ?? src;
  };
  const tableOf = (node: ts.Expression): string | null => {
    if (
      ts.isAwaitExpression(node) ||
      ts.isParenthesizedExpression(node) ||
      ts.isAsExpression(node) ||
      ts.isNonNullExpression(node)
    )
      return tableOf(node.expression);
    if (ts.isConditionalExpression(node))
      return tableOf(node.whenTrue) ?? tableOf(node.whenFalse);
    if (ts.isIdentifier(node)) {
      let scope: ts.Node = scopeOf(node);
      for (;;) {
        const table = variables.get(scope)?.get(node.text);
        if (table) return table;
        if (ts.isSourceFile(scope)) return null;
        scope = scopeOf(scope);
      }
    }
    if (
      !ts.isCallExpression(node) ||
      !ts.isPropertyAccessExpression(node.expression)
    )
      return null;
    const { name, expression } = node.expression;
    if (name.text !== "from") return tableOf(expression);
    // A storage bucket, or a schema the types do not describe.
    if (
      ts.isPropertyAccessExpression(expression) &&
      expression.name.text === "storage"
    )
      return null;
    if (
      ts.isCallExpression(expression) &&
      ts.isPropertyAccessExpression(expression.expression) &&
      expression.expression.name.text === "schema"
    )
      return null;
    return textOf(node.arguments[0], known);
  };

  const visit = (node: ts.Node): void => {
    // Children first: a chain's variable is known before its later calls,
    // because declarations come earlier in the file.
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer &&
      // `const { data } = await ...` is a result, and so is a plain name for
      // an awaited chain.
      !ts.isAwaitExpression(node.initializer)
    ) {
      const table = tableOf(node.initializer);
      if (table) {
        const scope = scopeOf(node);
        const names = variables.get(scope) ?? new Map<string, string>();
        names.set(node.name.text, table);
        variables.set(scope, names);
      }
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression)
    ) {
      const method = node.expression.name.text;
      const on = node.expression.expression;
      const [first, second] = node.arguments;
      const line = lineOf(node.expression.name);
      const add = (table: string, columns: readonly string[]) => {
        for (const column of columns)
          uses.columns.push({ line, table, method, column });
      };
      if (method === "from" && /(?:^|\.)storage$/.test(on.getText(src))) {
        const name = textOf(first, known);
        if (name) uses.buckets.push({ line, name });
      } else if (method === "invoke" && /\bfunctions$/.test(on.getText(src))) {
        const name = textOf(first, known);
        if (name) uses.invokes.push({ line, name: name.split(/[/?]/)[0]! });
      } else if (method === "rpc" && !/\.schema\(/.test(on.getText(src))) {
        const fn = textOf(first, known);
        if (fn)
          for (const arg of writtenColumns(second))
            uses.args.push({ line, fn, arg });
      } else if (
        method === "select" ||
        method === "or" ||
        BY_COLUMN.has(method) ||
        WRITES.has(method)
      ) {
        const table = tableOf(on);
        const options = second?.getText(src) ?? "";
        if (table && !/referencedTable|foreignTable/.test(options)) {
          const text = textOf(first, known);
          if (method === "select" && text) {
            for (const use of selectedColumns(table, text))
              uses.columns.push({ line, method, ...use });
            // Every column of the table itself.
            for (const part of topLevel(text))
              if (part === "*") uses.stars.push({ line, table });
          } else if (method === "or")
            add(table, filteredColumns(filterText(first, known)));
          else if (WRITES.has(method)) add(table, writtenColumns(first));
          else if (text && /^[A-Za-z_][\w]*$/.test(text)) add(table, [text]);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(src);
  return uses;
}
