import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A cast to a plain SupabaseClient turns off every check on table, column and
 * argument names. It was a stopgap while a migration was not in the generated
 * types, and it stayed after they caught up. Do not add a file here: update
 * src/integrations/supabase/types.ts in the same change as the migration.
 */
const cast = /as unknown as (SupabaseClient|\{\s*rpc)\b/;

describe("the database client keeps its types", () => {
  it("no API file casts them away", () => {
    const dir = "src/api/supabase";
    const files = readdirSync(dir).filter((file) => file.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(20);
    expect(cast.test("supabase as unknown as SupabaseClient;")).toBe(true);
    expect(
      files.filter((file) => cast.test(readFileSync(join(dir, file), "utf8"))),
    ).toEqual([]);
  });
});
