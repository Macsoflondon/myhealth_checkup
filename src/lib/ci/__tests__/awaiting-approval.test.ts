import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { columnsInTypes } from "../../../../scripts/lib/schema-types.mjs";
import { AWAITING_APPROVAL } from "./helpers/awaiting-approval";

/**
 * The names that three guards let through before the database has them
 * (database-names-exist, query-columns-exist, typed-database-client) are the
 * names of a draft the owner has been asked to approve, and no others.
 */
const TYPES = "src/integrations/supabase/types.ts";

describe("database changes that wait for the owner", () => {
  it.each(AWAITING_APPROVAL)(
    "$file is a draft outside the migrations and creates what its entry names",
    (draft) => {
      expect(draft.file).toMatch(/^docs\/[\w.-]+\.sql$/);
      // Applied means moved into supabase/migrations: take the entry out then.
      expect(existsSync(draft.file), draft.file).toBe(true);
      const sql = readFileSync(draft.file, "utf8");
      for (const name of draft.functions)
        expect(sql, name).toMatch(
          new RegExp(`create (?:or replace )?function public\\.${name}\\(`),
        );
      for (const entry of draft.columns) {
        const [table, column] = entry.split(".");
        expect(sql, entry).toMatch(
          new RegExp(
            `alter table public\\.${table}\\b[^;]*\\badd column ${column}\\b`,
          ),
        );
      }
      for (const file of draft.casts)
        expect(existsSync(join("src", file)), file).toBe(true);
    },
  );

  it("an entry goes once the generated types hold what it names", () => {
    const types = readFileSync(TYPES, "utf8");
    const tables = columnsInTypes(types);
    const applied = AWAITING_APPROVAL.filter(
      ({ functions, columns }) =>
        functions.some((name) =>
          new RegExp(`^ {6}${name}:`, "m").test(types),
        ) ||
        columns.some((entry) => {
          const [table, column] = entry.split(".");
          return tables.get(table!)?.has(column!) === true;
        }),
    );
    expect(applied.map(({ file }) => file)).toEqual([]);
  });

  it("would see an applied draft", () => {
    const tables = columnsInTypes(readFileSync(TYPES, "utf8"));
    expect(tables.get("provider_ratings")?.has("rating")).toBe(true);
    expect(tables.get("provider_ratings")?.has("listing_url")).toBe(false);
  });
});
