import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CALL_LOG_HINT,
  FUNCTION_COUNT,
  LOGGED_FUNCTIONS,
  UNLOGGED_FUNCTIONS,
} from "@/lib/admin/function-call-logs";

/**
 * Crux Control counts calls and failures from edge_function_logs, which only
 * a function wrapped in withInvocationLog writes. A function without it can
 * fail for weeks and every tile stays green. So a new function keeps a log,
 * and the figures on the tiles come from the list this test holds to the code.
 */
const ROOT = "supabase/functions";
const source = (name: string): string =>
  readFileSync(`${ROOT}/${name}/index.ts`, "utf8");
const folders = readdirSync(ROOT, { withFileTypes: true })
  .filter((e) => e.isDirectory() && existsSync(`${ROOT}/${e.name}/index.ts`))
  .map((e) => e.name)
  .sort();
/** The wrapper is what is served, under the function's own name. */
const keepsLog = (name: string): boolean => {
  const code = source(name);
  const served =
    /Deno\.serve\(\s*(?:withAdminCors\(\s*)?withInvocationLog\(\s*("[\w-]+"|[A-Z_]+)\s*,/.exec(
      code,
    )?.[1];
  if (!served) return false;
  return (
    served === JSON.stringify(name) ||
    code.includes(`const ${served} = ${JSON.stringify(name)}`)
  );
};

describe("server functions that keep a call log", () => {
  it("lists exactly the functions that are served through the log", () => {
    expect(folders.filter(keepsLog)).toEqual([...LOGGED_FUNCTIONS]);
  });

  it("gives a reason for every other function", () => {
    const { retired, switchedOff, outsideWatch, generated } =
      UNLOGGED_FUNCTIONS;
    expect(
      [
        ...LOGGED_FUNCTIONS,
        ...retired,
        ...switchedOff,
        ...outsideWatch,
        ...generated,
      ].sort(),
    ).toEqual(folders);
    for (const name of retired) {
      expect(source(name), name).toMatch(/\b410\b/);
      expect(source(name), name).not.toMatch(/createClient/);
    }
    for (const name of switchedOff)
      expect(source(name), name).toMatch(/legacy-gate\.ts/);
    // One read of one time, and no write that a log would have to explain.
    for (const name of outsideWatch) {
      expect(source(name).match(/\.from\(/g), name).toHaveLength(1);
      expect(source(name), name).toMatch(/\.select\("last_checked_at"\)/);
      expect(source(name), name).not.toMatch(
        /\.(insert|update|upsert|delete|rpc)\(/,
      );
    }
    for (const name of generated)
      expect(source(name), name).toMatch(/AUTO-GENERATED/);
  });

  it("puts the counted figures on the tile", () => {
    expect(FUNCTION_COUNT).toBe(folders.length);
    expect(CALL_LOG_HINT).toBe(
      `${folders.filter(keepsLog).length} of ${folders.length} functions keep a call log`,
    );
  });
});
