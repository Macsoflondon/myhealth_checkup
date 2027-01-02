#!/usr/bin/env node
/**
 * RLS / GRANTS lint for Supabase migrations.
 *
 * Enforces, for every `CREATE TABLE public.<name>` in a migration file:
 *   1) a matching `GRANT ... ON public.<name>` in the same file
 *   2) a matching `ALTER TABLE public.<name> ENABLE ROW LEVEL SECURITY`
 *
 * Only applies to migrations on/after CUTOFF — historical files are baselined.
 * Bump CUTOFF whenever you want to re-baseline after a sweep.
 *
 * Also refuses a migration that lets a signed-in session write the change log
 * or the function log again (scripts/lib/append-only-logs.mjs).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { appendOnlyViolations } from "./lib/append-only-logs.mjs";

const CUTOFF = "20260630"; // YYYYMMDD — only files with prefix >= this are enforced
const DIR = "supabase/migrations";

// Already-applied historical migrations restored verbatim from production's
// migration log on 2026-09-28. They were previously non-executing placeholders,
// so this lint never saw them. Their tables rely on Supabase default privileges,
// and the partitions created by the 2026-06-30 bootstrap did not enable RLS at the
// time. Production's exact privileges and RLS flags for every one of these tables
// are applied by 20260927190000_reconcile_out_of_band_production_state.sql.
// Grandfathered by exact file (or file and table) so the rule still applies to
// everything new.
//
// Restored verbatim on 2026-10-11 (applied in production on 2026-10-09): the
// biomarker lock table enables RLS and revokes all from anon and authenticated
// in the same file, leaving only postgres and service_role, which is exactly
// production's ACL. It needs no GRANT.
//
// Restored verbatim on 2026-10-16 (applied in production that day outside the
// repo): landing_signups enables RLS, revokes all from anon and keeps
// Supabase's default privileges for authenticated and service_role behind
// admin-only RLS policies. That matches production's ACL, so it has no GRANT.
//
// Restored verbatim on 2026-10-27 (applied in production on 2026-10-26 outside
// the repo): provider_test_exclusions enables RLS with an admin-only SELECT
// policy but has no GRANT, so it took Supabase's default privileges.
// 20261027234500_provider_test_exclusions_explicit_grants.sql sets its
// privileges explicitly (anon none, authenticated SELECT, service_role ALL).
//
// Restored verbatim on 2026-11-28 (applied in production on 2026-11-27 outside
// the repo): the biomarker audit snapshot tables enable RLS and revoke all from
// public, anon and authenticated in the same file, leaving only postgres and
// service_role, which matches production's ACL. They need no GRANT.
//
// Found on 30/12/2026, when the lint learned to read names without "public.":
// 001_full_schema creates five tables, and image_audit_results one, with bare
// names. Both files are applied and record what ran. In production every one
// of these tables has row level security on, and biomarker_knowledge_hub is now
// a view.
const BASELINE_FILES = new Set([
  "20260705210133_001_full_schema.sql",
  "20260630110630_enterprise_operational_intelligence_platform.sql",
]);
const BASELINE = new Set([
  "20260828161906_create_image_audit_results.sql:image_audit_results",
  "20260829113438_biomarker_canonical_phase1_add_columns.sql:biomarker_hub",
  "20260829113822_biomarker_canonical_phase4_taxonomy.sql:biomarker_category_map",
  "20260829234959_provider_test_biomarkers_link_table.sql:provider_test_biomarkers",
  "20260831120014_provider_tests_biomarkers_list_junk_guard.sql:known_scrape_junk_labels",
  "20261009091920_biomarker_layer_lock_20261009.sql:biomarker_lock_state",
  "20261016122323_create_landing_signups.sql:landing_signups",
  "20261026124821_provider_test_exclusions.sql:provider_test_exclusions",
  "20261127031539_biomarker_audit_20261127_01_backup.sql:biomarker_hub_backup_20261127",
  "20261127031539_biomarker_audit_20261127_01_backup.sql:provider_test_biomarkers_backup_20261127",
  "20261127031539_biomarker_audit_20261127_01_backup.sql:clinical_loinc_mappings_backup_20261127",
  "20261127031539_biomarker_audit_20261127_01_backup.sql:clinical_snomed_mappings_backup_20261127",
  "20261127031539_biomarker_audit_20261127_01_backup.sql:biomarker_category_map_backup_20261127",
  "20261127031539_biomarker_audit_20261127_01_backup.sql:known_scrape_junk_labels_backup_20261127",
  "20261127204005_biomarker_audit_20261127_03a_categories_panels_names.sql:provider_tests_junk_backup_20261127",
]);

const files = readdirSync(DIR)
  .filter((f) => f.endsWith(".sql"))
  .filter((f) => f.slice(0, 8) >= CUTOFF);

const violations = [];

for (const file of files) {
  if (BASELINE_FILES.has(file)) continue;
  const sql = readFileSync(join(DIR, file), "utf8");
  violations.push(...appendOnlyViolations(file, sql));
  // Without its comments, a block or the last line of the file included: a
  // grant that is commented out grants nothing.
  const stripped = sql
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n]*/g, "");
  // public.name, "public"."name" or a bare name, which lands in public. A name
  // followed by a dot is a schema other than public, and is not checked.
  // `create temp table` does not match, and `create table as` names nothing: it
  // is a command tag inside an event trigger.
  const tableRegex =
    /create\s+(?:unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?(?!(?:if\s+not|as)\b)(?:"?public"?\s*\.\s*)?"?([a-z_][a-z0-9_]*)"?(?![\w".])/gi;
  let m;
  while ((m = tableRegex.exec(stripped)) !== null) {
    const tbl = m[1];
    const named = `(?:"?public"?\\.)?"?\\b${tbl}\\b"?`;
    const grantRe = new RegExp(
      `grant\\s+[^;]+\\son\\s+(?:table\\s+)?(?:[\\w".]+\\s*,\\s*)*${named}(?=[\\s,])`,
      "i",
    );
    const rlsRe = new RegExp(
      `alter\\s+table\\s+(?:if\\s+exists\\s+)?(?:only\\s+)?${named}\\s+enable\\s+row\\s+level\\s+security`,
      "i",
    );
    if (!grantRe.test(stripped) && !BASELINE.has(`${file}:${tbl}`)) {
      violations.push(`${file}: public.${tbl} — missing GRANT statement`);
    }
    if (!rlsRe.test(stripped)) {
      violations.push(
        `${file}: public.${tbl} — missing ENABLE ROW LEVEL SECURITY`,
      );
    }
  }
}

if (violations.length) {
  console.error("✗ RLS/GRANTS lint failed:\n");
  for (const v of violations) console.error("  " + v);
  console.error(
    `\nEvery new public table must ship GRANTs + RLS in the same migration,\nand the change log and the function log stay append-only.`,
  );
  process.exit(1);
}
console.log(
  `✓ RLS/GRANTS lint: ${files.length} migration(s) checked, no violations.`,
);
