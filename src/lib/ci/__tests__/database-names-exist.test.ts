import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { awaitedFunctions } from "./helpers/awaiting-approval";

/**
 * Every table, view and function the site and the edge functions name must be
 * in the generated database types. A name that is not there answers an error
 * at run time.
 *
 * This replaced the Biomarker Reference Audit (30/12/2026), a workflow that
 * printed 726 notes on every run and could not fail.
 */
const TYPES = "src/integrations/supabase/types.ts";

/**
 * Calls that are known to be broken, each with what removes it. Take the entry
 * out with the call.
 */
const BEING_REMOVED: Record<string, string> = {};

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory())
      return /^(__tests__|_vendor|fixtures|testing|node_modules)$/.test(
        entry.name,
      )
        ? []
        : walk(path);
    return /\.tsx?$/.test(path) && !/\.(test|spec)\.tsx?$/.test(path)
      ? [path]
      : [];
  });

/** The names in one section of the public schema. */
function section(types: string, name: "Tables" | "Views" | "Functions") {
  const start = types.indexOf(`\n    ${name}: {\n`);
  const body = types.slice(start, types.indexOf("\n    };", start));
  const names = [...body.matchAll(/^ {6}([a-z_0-9]+):/gm)].map((m) => m[1]!);
  return names;
}

interface Use {
  file: string;
  line: number;
  kind: "from" | "rpc";
  name: string;
}

function databaseNames(file: string, source: string): Use[] {
  // Comments name objects that are gone. Same length, so lines still match.
  const code = source.replace(
    /\/\*[\s\S]*?\*\/|(?<![:"'`\w])\/\/[^\n]*/g,
    (comment) => comment.replace(/[^\n]/g, " "),
  );
  return [
    ...code.matchAll(
      /\.(from|rpc)\s*(?:<[^()]*>)?\(\s*(?:["'`]([A-Za-z_0-9-]+)["'`]|([A-Z][A-Z0-9_]*)\s*[,)])/g,
    ),
  ].flatMap((match) => {
    const before = code.slice(0, match.index).trimEnd();
    // A storage bucket, or a table in a schema the types do not describe.
    if (/\.storage$|\.schema\([^)]*\)$/.test(before)) return [];
    // A name kept in a constant of the same file.
    const name =
      match[2] ??
      new RegExp(`\\bconst ${match[3]}\\s*=\\s*["'\`]([\\w-]+)["'\`]`).exec(
        code,
      )?.[1];
    if (!name) return [];
    return [
      {
        file,
        line: before.split("\n").length,
        kind: match[1] as Use["kind"],
        name,
      },
    ];
  });
}

describe("database names in the code", () => {
  const types = readFileSync(TYPES, "utf8");
  const relations = new Set([
    ...section(types, "Tables"),
    ...section(types, "Views"),
  ]);
  const functions = new Set(section(types, "Functions"));
  const unknown = (uses: Use[]) =>
    uses
      .filter(({ kind, name }) =>
        kind === "from"
          ? !relations.has(name)
          : // A function of a draft the owner has not applied yet.
            !functions.has(name) && !awaitedFunctions.has(name),
      )
      .map(({ file, line, kind, name }) => `${file}:${line} ${kind} ${name}`);
  const uses = [...walk("src"), ...walk("supabase/functions")]
    .filter((file) => file !== TYPES)
    .flatMap((file) => databaseNames(file, readFileSync(file, "utf8")));

  it("reads the types and finds the names", () => {
    expect(relations.size).toBeGreaterThan(100);
    expect(relations).toContain("biomarkers_library");
    expect(functions.size).toBeGreaterThan(50);
    expect(uses.filter(({ kind }) => kind === "from").length).toBeGreaterThan(
      200,
    );
    expect(uses.filter(({ kind }) => kind === "rpc").length).toBeGreaterThan(
      40,
    );
  });

  it("every one exists", () => {
    expect(
      unknown(uses).filter(
        (use) => !(use.replace(/:\d+ /, " ") in BEING_REMOVED),
      ),
    ).toEqual([]);
  });

  it("finds a name that does not exist", () => {
    const found = databaseNames(
      "example.ts",
      [
        "// supabase.from('old_table') was here",
        'await supabase.from("biomarker_libary").select("*");',
        "await supabase\n  .rpc('match_biomarker', {});",
        'supabase.storage.from("test-results");',
        'supabase.schema("private").from("os_plugin_config");',
        'const OLD_TABLE = "gone_table";',
        "supabase.from(OLD_TABLE);",
        'supabase.rpc<unknown>("gone_function");',
      ].join("\n"),
    );
    expect(unknown(found)).toEqual([
      "example.ts:2 from biomarker_libary",
      "example.ts:3 rpc match_biomarker",
      "example.ts:8 from gone_table",
      "example.ts:9 rpc gone_function",
    ]);
  });
});
