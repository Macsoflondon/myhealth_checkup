import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Four places name the user_profiles fields that are stored encrypted: the
 * browser service that encrypts them, the functions that decrypt and audit
 * them, the database trigger that refuses a plain value, and the table
 * itself. They drifted once: the decrypt function went on naming four
 * columns after a migration dropped them, its ownership read failed, and
 * every stored value read back as empty.
 */
const ROOT = process.cwd();
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

/** The quoted names in the first array literal after a marker. */
function listAfter(source: string, marker: string): string[] {
  const from = source.indexOf(marker);
  if (from < 0) throw new Error(`"${marker}" not found`);
  const open = source.indexOf("[", from + marker.length);
  const close = source.indexOf("]", open);
  return [...source.slice(open, close).matchAll(/["']([a-z0-9_]+)["']/g)].map(
    (match) => match[1],
  );
}

const edge = listAfter(
  read("supabase/functions/_shared/sensitive-profile-fields.ts"),
  "export const SENSITIVE_USER_PROFILE_FIELDS =",
);
const browser = listAfter(
  read("src/services/EncryptionService.ts"),
  "export const SENSITIVE_USER_PROFILE_FIELDS =",
);

const MIGRATIONS = "supabase/migrations";
const triggerMigration = readdirSync(join(ROOT, MIGRATIONS))
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .filter((name) =>
    /sensitive_fields\s+TEXT\[\]/i.test(read(`${MIGRATIONS}/${name}`)),
  )
  .at(-1);

/** The columns of user_profiles in the generated database types. */
function profileColumns(): string[] {
  const types = read("src/integrations/supabase/types.ts");
  const table = types.indexOf("user_profiles: {");
  const row = types.indexOf("Row: {", table);
  const end = types.indexOf("}", row);
  return [...types.slice(row, end).matchAll(/^\s+([a-z0-9_]+)\??:/gm)].map(
    (match) => match[1],
  );
}

describe("the encrypted profile fields", () => {
  it("are the same in the browser and in the functions", () => {
    expect(edge.length).toBeGreaterThan(0);
    expect([...browser].sort()).toEqual([...edge].sort());
  });

  it("are the ones the database trigger enforces", () => {
    expect(triggerMigration).toBeDefined();
    const trigger = listAfter(
      read(`${MIGRATIONS}/${triggerMigration}`),
      "sensitive_fields TEXT[]",
    );
    expect([...trigger].sort()).toEqual([...edge].sort());
  });

  it("are all columns of user_profiles", () => {
    const columns = profileColumns();
    expect(columns).toContain("user_id");
    expect(edge.filter((field) => !columns.includes(field))).toEqual([]);
  });

  it("are not listed a second time inside a function", () => {
    for (const file of [
      "supabase/functions/encrypt-sensitive-data/index.ts",
      "supabase/functions/encryption-status/index.ts",
    ]) {
      const source = read(file);
      expect(source).toContain("../_shared/sensitive-profile-fields.ts");
      expect(source).not.toMatch(/["']phone_number["']/);
    }
  });
});
