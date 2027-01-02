import { readdirSync, readFileSync } from "node:fs";

const FOLDER = "supabase/migrations";

/**
 * The path of one migration by its name. A migration that is not applied yet
 * can still get a new version number, so a test never names the number.
 */
export function migrationFile(name: string): string {
  const found = readdirSync(FOLDER).filter(
    (file) => file.slice(15) === `${name}.sql`,
  );
  if (found.length !== 1)
    throw new Error(`${found.length} migrations are named ${name}`);
  return `${FOLDER}/${found[0]}`;
}

/**
 * A function as the newest migration that defines it leaves it, from its name
 * to the end of its body. A test that reads one file goes on passing when a
 * later file replaces the function.
 */
export function newestDefinition(name: string): string {
  const definition = new RegExp(
    String.raw`create (?:or replace )?function ${name.replace(".", String.raw`\.`)}\s*\([\s\S]*?\bas\s+(\$\w*\$)[\s\S]*?\1`,
    "gi",
  );
  const found = readdirSync(FOLDER)
    .filter((file) => file.endsWith(".sql"))
    .sort()
    .flatMap((file) => [
      ...readFileSync(`${FOLDER}/${file}`, "utf8").matchAll(definition),
    ])
    .at(-1)?.[0];
  if (!found) throw new Error(`No migration defines ${name}`);
  return found;
}
