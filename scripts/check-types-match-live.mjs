#!/usr/bin/env node
/**
 * Compares the tables, views and columns in src/integrations/supabase/types.ts
 * with the live database. The other guards check the code against that file, so
 * a column dropped outside a migration (saved_providers.created_at was) passes
 * them all while visitors see an empty list.
 *
 * Requires SUPABASE_DB_URL and psql. Read-only: one SELECT. Run it on main
 * after the migrations have been applied (.github/workflows/migration-parity.yml);
 * a pull request's own new columns are not in the database yet.
 */
import { readFileSync } from "node:fs";
import {
  columnsInTypes,
  compareColumns,
  parseLiveColumns,
  publicDifferences,
} from "./lib/schema-types.mjs";
import { readDatabase } from "./lib/read-database.mjs";

const dbUrl = process.env["SUPABASE_DB_URL"];
if (!dbUrl) {
  console.error("✗ SUPABASE_DB_URL is not set. The check cannot run.");
  process.exit(1);
}

const output = readDatabase(
  dbUrl,
  `select c.relname, a.attname, c.relispartition
   from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   join pg_catalog.pg_attribute a on a.attrelid = c.oid
   where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
     and a.attnum > 0 and not a.attisdropped
   order by 1, 2`,
);
const { live, partitions } = parseLiveColumns(output);
if (live.size === 0) {
  console.error("✗ The database listed no table, so nothing was compared.");
  process.exit(1);
}
const differences = compareColumns(
  columnsInTypes(readFileSync("src/integrations/supabase/types.ts", "utf8")),
  live,
  partitions,
);
if (differences.length > 0) {
  const lines =
    process.env["GITHUB_ACTIONS"] === "true"
      ? publicDifferences(differences)
      : differences;
  console.error(
    [
      `✗ The generated types and the database differ in ${differences.length} places:`,
      ...lines.map((line) => `  ${line}`),
    ].join("\n"),
  );
  // Not process.exit(): on a busy machine that cut the end of the list off.
  process.exitCode = 1;
} else console.log(`✓ The types match all ${live.size} tables and views.`);
