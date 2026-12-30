import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A cast to a plain SupabaseClient turns off every check on table, column and
 * argument names. It was a stopgap while a migration was not in the generated
 * types, and it stayed after they caught up. Do not add a file here: update
 * src/integrations/supabase/types.ts in the same change as the migration.
 */
const STILL_CAST = [
  "alertDeliveries.api.ts",
  "categoryRules.api.ts",
  "control-figures.api.ts",
];

describe("the database client keeps its types", () => {
  it("no other API file casts them away", () => {
    const dir = "src/api/supabase";
    const cast = readdirSync(dir)
      .filter((file) => file.endsWith(".ts"))
      .filter((file) =>
        /as unknown as SupabaseClient\b/.test(
          readFileSync(join(dir, file), "utf8"),
        ),
      )
      .filter((file) => !STILL_CAST.includes(file));
    expect(cast).toEqual([]);
  });
});
