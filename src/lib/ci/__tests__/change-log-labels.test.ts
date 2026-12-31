import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ACTION_LABELS,
  actionLabel,
  actionPattern,
  RESOURCE_LABELS,
  resourceLabel,
} from "@/lib/admin/change-log-labels";
import { ADMIN_RUNS } from "../../../../supabase/functions/_shared/admin-runs";

/**
 * The Change log shows words, not stored names. This reads every statement in
 * the repository that writes to admin_activity_log and fails when an action or
 * a resource type it writes has no words in change-log-labels.ts.
 */
const walk = (dir: string, ending: RegExp): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory())
      return /^(__tests__|_vendor|testing|node_modules)$/.test(entry.name)
        ? []
        : walk(path, ending);
    return ending.test(path) && !/[._]test\.tsx?$/.test(path) ? [path] : [];
  });

/**
 * Names put together at run time, by the text that builds them. A new way to
 * build one is not in this list, so it fails until someone adds its names.
 */
const RECIPIENT = ["insert", "update", "delete"].map(
  (change) => `alert_recipient_${change}`,
);
const BUILT: Record<string, string[]> = {
  "'alert_recipient_' || lower(tg_op)": RECIPIENT,
  "`alert_recipient_${operation}`": RECIPIENT,
  v_action: ["os_plugin_secret_removed", "os_plugin_secret_set"],
  // logFreeze() in clinicalSafety.api.ts, typed as one of the two.
  action: ["emergency_freeze", "emergency_unfreeze"],
  // recordedRun() in _shared/admin-activity.ts, typed by the list of its names.
  run: Object.keys(ADMIN_RUNS),
  type: Object.values(ADMIN_RUNS).map((run) => run.type),
  // The tool names of the AI assistant connection, worded by their prefix.
  "`mcp.${toolName}`": ["mcp.get_platform_health"],
};

interface Written {
  actions: string[];
  types: string[];
}

/** Splits on commas that are not inside brackets or quotes. */
function topLevel(text: string): string[] {
  const parts = [""];
  let depth = 0;
  let quoted = false;
  for (const char of text) {
    if (char === "'") quoted = !quoted;
    if (!quoted && char === "(") depth++;
    if (!quoted && char === ")") depth--;
    if (depth < 0) break;
    if (!quoted && depth === 0 && char === ",") parts.push("");
    else parts[parts.length - 1] += char;
  }
  return parts.map((part) => part.trim());
}

function names(expression: string): string[] {
  const built = BUILT[expression];
  if (built) return built;
  // TG_OP values are upper case and name no action.
  const literals = [...expression.matchAll(/'([^']*)'|"([^"]*)"/g)]
    .map((match) => match[1] ?? match[2] ?? "")
    .filter((name) => !/^(INSERT|UPDATE|DELETE)$/.test(name));
  return literals.length > 0 ? literals : [`cannot read: ${expression}`];
}

function fromSql(sql: string): Written[] {
  // "public"."admin_activity_log" is the same table.
  const code = sql.replace(/--[^\n]*/g, "").replaceAll('"', "");
  return [
    ...code.matchAll(
      /insert\s+into\s+(?:public\.)?admin_activity_log(?:\s+as\s+\w+)?\s*\(([^)]*)\)\s*(values\s*\(|select\s)/gi,
    ),
  ].map((match) => {
    const columns = match[1]!.split(",").map((name) => name.trim());
    const values = topLevel(code.slice(match.index + match[0].length));
    const of = (column: string) => values[columns.indexOf(column)] ?? "";
    return {
      actions: names(of("action")),
      types: names(of("resource_type")),
    };
  });
}

function fromTypeScript(source: string): Written[] {
  return [
    ...source.matchAll(
      /\.from\(\s*["']admin_activity_log["']\s*\)\s*\.insert\(([\s\S]*?)\n\s*\}?,?\s*\]?\s*\)/g,
    ),
  ].map((match) => {
    const field = (name: string) => {
      const found = new RegExp(
        `\\b${name}(?::\\s*([^\\n]+?))?,\\s*(?:\\n|$)`,
      ).exec(match[1]!);
      return found ? (found[1] ?? name) : "";
    };
    return {
      actions: names(field("action")),
      types: names(field("resource_type")),
    };
  });
}

const sql = walk("supabase/migrations", /\.sql$/).flatMap((file) =>
  fromSql(readFileSync(file, "utf8")),
);
const code = [
  ...walk("src", /\.tsx?$/),
  ...walk("supabase/functions", /\.ts$/),
].flatMap((file) => fromTypeScript(readFileSync(file, "utf8")));

describe("words for the change log", () => {
  it("reads the statements, however the name is written", () => {
    expect(
      fromSql(`insert into public.admin_activity_log (admin_user_id, action, resource_type)
        values (coalesce(a, b), case when tg_op = 'INSERT' then 'x_on' else 'x_off' end, 'thing');`),
    ).toEqual([{ actions: ["x_on", "x_off"], types: ["thing"] }]);
    expect(
      fromTypeScript(
        `db.from("admin_activity_log").insert({\n  action: verb + noun,\n  resource_type: "thing",\n})`,
      ),
    ).toEqual([{ actions: ["cannot read: verb + noun"], types: ["thing"] }]);
  });

  it("finds every writer in the repository", () => {
    const writers = (files: string[], pattern: RegExp) =>
      files.reduce(
        (sum, file) =>
          sum +
          [
            ...readFileSync(file, "utf8")
              .replace(/--[^\n]*/g, "")
              .matchAll(pattern),
          ].length,
        0,
      );
    expect(sql.length).toBe(
      writers(
        walk("supabase/migrations", /\.sql$/),
        /insert\s+into\s+"?(?:public"?\.)?"?admin_activity_log/gi,
      ),
    );
    expect(code.length).toBe(
      writers(
        [...walk("src", /\.tsx?$/), ...walk("supabase/functions", /\.ts$/)],
        /from\(\s*["']admin_activity_log["']\s*\)\s*\.insert\(/g,
      ),
    );
    expect(sql.length).toBeGreaterThan(10);
    expect(code.length).toBeGreaterThan(5);
  });

  it("gives words to every action and resource type they write", () => {
    const written = [...sql, ...code];
    const actions = new Set(written.flatMap((row) => row.actions));
    const types = new Set(written.flatMap((row) => row.types));
    expect([...actions].filter((name) => actionLabel(name) === null)).toEqual(
      [],
    );
    expect([...types].filter((name) => !(name in RESOURCE_LABELS))).toEqual([]);
  });

  it("uses plain words, and one action for each", () => {
    const labels = Object.values(ACTION_LABELS);
    expect(labels.filter((label) => /_/.test(label))).toEqual([]);
    expect(new Set(labels).size).toBe(labels.length);
    expect(actionLabel("mcp.get_platform_health")).toBe(
      "AI assistant read: get platform health",
    );
    expect(actionLabel("toString")).toBeNull();
  });

  it("finds an action by its words and by its name", () => {
    const STORED = [
      ...Object.keys(ACTION_LABELS),
      "mcp.get_platform_health",
      "an_old_name",
    ];
    // The pattern goes to Postgres, whose "~*" reads these the same way.
    const finds = (text: string) =>
      STORED.filter((name) => new RegExp(actionPattern(text), "i").test(name));
    expect(finds("Turned OFF")).toEqual(["os_plugin_turned_off"]);
    expect(finds("alert_re")).toContain("alert_reopened");
    expect(finds("old_name")).toEqual(["an_old_name"]);
    // Every row the page words as the AI assistant, not the refusals alone.
    expect(finds("AI assistant")).toEqual([
      "mcp.denied",
      "mcp.get_platform_health",
    ]);
    expect(finds("mcp.")).toEqual(["mcp.denied", "mcp.get_platform_health"]);
    expect(finds("AI assistant read: get platform")).toEqual([
      "mcp.get_platform_health",
    ]);
    expect(finds("platform health")).toEqual(["mcp.get_platform_health"]);
    // Typed text is text, never a pattern of its own.
    expect(finds(".*")).toEqual([]);
    expect(finds("(")).toEqual([]);
  });

  // Read from the live table on 31/12/2026: nothing in the code writes these.
  it("has words for the types that older rows hold", () => {
    for (const type of [
      "cron_job",
      "encryption_keys",
      "provider_test_mapping",
      "soc_incident",
      "soc_incidents",
    ])
      expect(resourceLabel(type), type).not.toBe(type);
  });
});
