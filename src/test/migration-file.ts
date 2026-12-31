import { readdirSync } from "node:fs";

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
