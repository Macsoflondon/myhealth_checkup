import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { awaitedCasts } from "./helpers/awaiting-approval";

/**
 * A cast to a plain SupabaseClient turns off every check on table, column and
 * argument names. It was a stopgap while a migration was not in the generated
 * types, and it stayed after they caught up. Do not add a file here: update
 * src/integrations/supabase/types.ts in the same change as the migration.
 *
 * The one case that cannot: a change drafted for the owner's approval and not
 * applied yet. Its file is named in helpers/awaiting-approval.ts, and
 * awaiting-approval.test.ts fails once the types hold what the draft adds.
 */
const cast =
  /as unknown as (?:SupabaseClient|\{\s*rpc)\b|\bsupabase(?:Admin)? as (?:any|unknown as any|never)\b/;

describe("the database client keeps its types", () => {
  it("no file of the site casts them away", () => {
    const dir = "src";
    const files = readdirSync(dir, {
      recursive: true,
      encoding: "utf8",
    }).filter(
      (file) => /\.tsx?$/.test(file) && !/\.test\.|__tests__/.test(file),
    );
    expect(files.length).toBeGreaterThan(500);
    expect(cast.test("supabase as any")).toBe(true);
    expect(cast.test("supabase as unknown as SupabaseClient;")).toBe(true);
    expect(
      files
        .filter((file) => cast.test(readFileSync(join(dir, file), "utf8")))
        .map((file) => file.replaceAll("\\", "/"))
        .filter((file) => !awaitedCasts.has(file)),
    ).toEqual([]);
  });
});
