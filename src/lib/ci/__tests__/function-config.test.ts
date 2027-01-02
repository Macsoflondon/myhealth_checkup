import { existsSync, readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

/**
 * supabase/config.toml has one entry for each function folder. The Supabase
 * command line tool turns the gateway's token check on for a function with no
 * entry, which would shut out its cron job or its visitors. An entry with no
 * folder makes every Supabase preview fail.
 */
const ROOT = "supabase/functions";
const folders = readdirSync(ROOT, { withFileTypes: true })
  .filter(
    (entry) =>
      entry.isDirectory() && existsSync(`${ROOT}/${entry.name}/index.ts`),
  )
  .map((entry) => entry.name)
  .sort();
const config = readFileSync("supabase/config.toml", "utf8");
const entries = [
  ...config.matchAll(
    /^\[functions\.([\w-]+)\]\s*\nverify_jwt = (true|false)$/gm,
  ),
].map((match) => match[1] ?? "");

it("names each function folder once, and nothing else", () => {
  expect(folders.length).toBeGreaterThan(70);
  expect([...entries].sort()).toEqual(folders);
});

it("says a function is retired exactly when it answers 410", () => {
  const retired = folders.filter((name) =>
    /JSON\.stringify\(\{\s*error:\s*"Retired /.test(
      readFileSync(`${ROOT}/${name}/index.ts`, "utf8"),
    ),
  );
  for (const name of [
    "quiz-recommendations",
    "sports-test-recommendations",
    "test-recommendations",
  ])
    expect(retired).toContain(name);
  // No comment above an entry may still describe what a retired one did.
  for (const name of retired) {
    const before = config.slice(0, config.indexOf(`[functions.${name}]`));
    const comment = before.slice(before.lastIndexOf("\n# ") + 1).split("\n")[0];
    expect(comment, name).toMatch(/retired|410/i);
  }
});
