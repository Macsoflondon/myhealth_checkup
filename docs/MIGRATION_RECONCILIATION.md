# Migration reconciliation inventory and policy

**Created:** 14 September 2026 · **Scope:** W2 of `docs/PHASE_0_AUDIT_WORKLIST.md`
**Companions:** `docs/MIGRATION_HISTORY.md`, `docs/PHASE_0_ARCHITECTURE_AUDIT.md`

This document records what the historical migration drift actually consists of, and the
policy that governs which of it is brought back under schema version control.

## Update, 28 September 2026: the repository now rebuilds production exactly

**This supersedes the marker-file policy below.** The 14 September policy kept
schema-bearing history as non-executing marker files and excluded catalogue DML. That
left the repository unable to build a working database. Every Supabase Preview branch
failed with `relation "public.scrape_change_events" does not exist`, because the
table's only `CREATE TABLE` sat inside a marker file.

What was found:

| Finding                                                                                       | Count                                                                   |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Migration files that were non-executing placeholders (`SELECT 1 WHERE FALSE` or comment-only) | 99                                                                      |
| Applied versions excluded from the repository by policy (all pure catalogue DML)              | 33                                                                      |
| Differences between production and a database rebuilt from the repository                     | 512                                                                     |
| Remote parity check able to detect any of this                                                | No: `SUPABASE_DB_URL` has never been set, so the remote half never runs |

The out-of-band production changes included two `private` tables used by
`admin-recovery`, 9 columns on existing tables (including `provider_tests.goals` and
the phlebotomy cost columns), 34 indexes added and 144 dropped, 182 RLS policy
differences, anon `SELECT` revoked on 40 tables and views (user data, audit logs and
the executive views among them), RLS enabled on 20 tables, the
`ensure_rls` event trigger, 22 cron jobs (every live `mhc-*` scraper) created and 4
legacy ones removed, and 20 tables added to the Realtime publication.

What changed:

1. **Every applied version is committed, verbatim.** The 99 placeholders now hold
   the exact SQL production recorded in `supabase_migrations.schema_migrations`, and
   the 33 excluded versions are committed the same way. Each file's header gives the
   md5 of the recorded statements. `.excluded-versions` is now empty.
2. **This is safe for production.** The migration runner never re-runs a version
   production has already recorded. These files run only when a database is built
   from scratch (preview branches, local development).
3. **Replay adaptations are minimal and documented in place.** Where the recorded SQL
   could not run on a fresh database, the file carries a `Replay adaptation` note.
   There are eight: a foreign-key guard on a production-only user id, an unrecorded
   `DROP VIEW`, the `biomarker_hub` base table (created in production outside any
   migration), extension schemas for `vector` and `pg_net`, cron jobs addressed by
   name instead of production job id, and two sets of columns placed where production
   actually had them. Production's result is identical in every case.
4. **One reconciliation migration covers the rest.**
   `20260927190000_reconcile_out_of_band_production_state.sql` brings a rebuilt
   database to production's state as of 28 September. It was generated from a
   structured comparison of production's catalogue against a fresh replay, and every
   statement is idempotent. On 28 September its version was recorded in production as
   applied without being run (the equivalent of `supabase migration repair --status
applied`), because production already has that state. Repository and production now
   hold the same 402 versions.
5. **Privileges no longer depend on the platform's defaults.** Production is an older
   Supabase project whose default privileges grant anon, authenticated and service_role
   full table access. Newer projects, including preview branches, grant almost nothing
   by default, so migrations that relied on defaults produced different privileges on a
   preview even though they all succeeded. The reconciliation sets production's default
   privileges explicitly and applies production's exact privileges to every table, view,
   sequence and function.

Verification (28 September 2026): all 402 migrations replayed on a fresh Supabase stack
(Postgres 17.6, CLI 2.118.0) with no errors. The result was then compared with
production on tables, column order, types and defaults, constraints, indexes, full
function bodies, views, triggers, event triggers, RLS flags and policies, table,
column and function privileges, owners, comments, extensions and their schemas,
publications, storage bucket settings, and every cron job's schedule and command. The
same comparison was run against a hosted Supabase Preview branch built from this
repository: every section was byte-identical to production. The only differences
remaining are:

- grants to `db_admin_role`, a login role with `BYPASSRLS` that exists only in
  production. It is not recreated in other environments; grants to it apply only where
  it exists. **Confirm who created this role and whether it still needs to exist.**
- items owned by the Supabase platform: extension versions, `pg_graphql` event trigger
  tags, Realtime's default privileges and its daily message partitions, and storage
  service indexes.

**Rule from now on: every schema, privilege, policy or cron change goes through a
migration file committed to this repository.** Changes made in the dashboard or SQL
editor are what caused this drift. To catch any recurrence, set the `SUPABASE_DB_URL`
repository secret so the remote half of `migration-parity.yml` actually runs.

## Update, 11 October 2026: October drift closed

Between 5 and 9 October, eight migrations were applied to production through the
Lovable migration tool without a file reaching this repository, and one file reached the
repository under a version production never recorded. Both directions are now closed.

- **Eight production-only versions restored** (five verbatim, three with the replay
  adaptations below): `20261005004752`
  (lola_catalogue_corrections) and seven `20261009*` biomarker migrations (two hub synonym
  batches, missing hub entries, the library clean-up with `entity_type` and its views, the
  biomarker data-layer lock, the Clinilabs biomarker lists, and hub labels for Clinilabs). Each file carries the standard
  header and the md5 of the recorded statement in `schema_migrations`. The five verbatim
  files match it byte for byte; each adapted file differs from it in one line, apart from the header.
- **Three replay adaptations.** `20261009065418`, `20261009091226` and `20261009110924`
  each contain a check that raised an exception unless production's catalogue data was
  present. That data was loaded outside migrations or came from the scrapers, so a fresh
  database stopped at the first of them. Each check now reports with a notice instead.
  The rest of each file runs unchanged and matches only the rows that exist. Production
  ran the original checks, and they passed.
- **`20261004221500_lola_catalogue_corrections.sql` removed.** Production ran an earlier
  draft of that file and recorded it as `20261005004752` (commit `3b2f4fb`, with comment lines and leading and
  trailing blank lines removed).
  The only later addition, Peak Insights 70 at "2-3 working days", is already in
  production's data, from a direct write at 14:47 UTC on 5 October. The unit test that
  compared that file with `buildLolaCatalogueSql()` is removed with it. A catalogue change
  now goes in a new migration.
- **Known fresh-build differences (data only),** confirmed on the PR #67 Supabase preview
  rebuild on 13 October:
  - Peak Insights 70 replays as "2 working days".
  - The preview has 5 hub rows tagged `provider_test_audit_2026-10-09` (from
    `20261009065616` and `20261009111016`); production has 206.
  - Two of those 5 are malformed: `{"value": "Total IgE"} (specific IgE)` and
    `{"value": "300 Individual Allergens"} (specific IgE)`. The Clinilabs ALEX row seeded by
    `20260405134122` stores its list as `{"value": …}` objects.
  - Each fresh database generates its own biomarker lock key.

  None affects the schema.

Check, 11 October 2026: the repository's versions, excluding the new
`20261011150000`, hash to the same md5 as production's 420 recorded versions
(`d128230038a24c378820d52a33170158`, the md5 of the sorted versions joined by commas).

## Update, 27 October 2026: late-October drift closed

Between 23 and 26 October, nine migrations were applied to production directly
(`created_by` support@myhealthcheckup.co.uk) without a file reaching this repository. The
remote parity check caught all nine on run #1032 of `migration-parity.yml`.

- **Nine production-only versions restored** (six verbatim, three with the replay
  adaptation below). Each file carries the standard header and the md5 of the recorded
  statement in `schema_migrations`, and each recorded statement was checked against that
  md5 before the file was written.

  | Version          | Name                                           |
  | ---------------- | ---------------------------------------------- |
  | `20261023005220` | clinilabs_single_marker_canonical_category     |
  | `20261025203717` | provider_tests_gallery_image_urls              |
  | `20261026124821` | provider_test_exclusions                       |
  | `20261026140133` | randox_sample_types_correct_20261026           |
  | `20261026140150` | randox_kit_images_schedule (adapted)           |
  | `20261026140250` | randox_kit_images_rerun_after_scrape (adapted) |
  | `20261026140754` | randox_remove_non_blood_listings (adapted)     |
  | `20261026141533` | unified_view_sample_tokens_capillary_nail      |
  | `20261026141546` | randox_collection_method_casing                |

- **One replay adaptation, applied to three files.** `20261026140150`, `20261026140250`
  and `20261026140754` each ended with one-off `net.http_get` calls that started
  production's Randox scrapers immediately. The URL includes the Vault secret
  `mhc_sync_secret`, which no migration creates. On a fresh database the URL is null and
  pg_net rejects the insert into `net.http_request_queue` with a not-null violation
  (confirmed against production's pg_net 0.20.3 with a rolled-back probe). Those calls
  now run only when the secret exists and report a notice otherwise. The cron job
  `randox-kit-images` and every other statement replay unchanged. Production ran the
  original calls.
- **`randox-kit-images` edge function committed.** The cron job above calls it every six
  hours, but it existed only in the Supabase dashboard (version 2, deployed 26 October).
  Its source is now in `supabase/functions/randox-kit-images/`, formatted to the repository
  style with no change in behaviour, and registered in `supabase/config.toml` with
  `verify_jwt = false` like the `mhc-*` functions.
- **`provider_test_exclusions` privileges set explicitly.** `20261026124821` created the
  table with RLS but no GRANT, so Supabase defaults gave anon and authenticated every
  privilege on it, including TRUNCATE, which RLS does not cover. The RLS/GRANTS lint
  flagged it. The restored file stays verbatim and is grandfathered in
  `scripts/check-rls-grants.mjs`. New migration
  `20261027234500_provider_test_exclusions_explicit_grants.sql` revokes everything from
  PUBLIC, anon and authenticated, grants SELECT to authenticated (RLS keeps it admin only)
  and ALL to service_role. It was dry-run against production in a rolled-back block, then
  applied to production on 27 October under its file version. The recorded statement's md5
  matches the committed file (`e329352feff9fb5e0822a48b56757489`).

Check, 27 October 2026: the repository holds 440 versions, and they hash to the same md5
as production's 440 recorded versions (`399f79708d03b5ef6a033c4ac87be1ba`).

Cause: changes applied straight to production again. The rule in the 28 September update
stands: commit the migration file first, then apply it.

The sections below are the original 14 September inventory, kept for the record.

## Update, 29 November 2026: biomarker audit tail restored, preview replay unblocked

Six migrations from the 27 November biomarker audit were applied to production on
29 November through the Supabase tool without a file reaching this repository. The
remote parity check caught all six.

- **Six production-only versions restored verbatim.** Each file carries the standard
  header and the md5 of the recorded statement, checked against `schema_migrations`
  before the file was written.

  | Version          | Name                                                                      |
  | ---------------- | ------------------------------------------------------------------------- |
  | `20261129010654` | biomarker_audit_20261127_23a_reference_additions_organ_hormone            |
  | `20261129010947` | biomarker_audit_20261127_23b_reference_additions_immunity_infection_other |
  | `20261129011023` | biomarker_audit_20261127_24_refresh_provider_links                        |
  | `20261129011437` | biomarker_audit_20261127_25_unlinked_label_resolution                     |
  | `20261129011545` | biomarker_audit_20261127_26_exact_label_synonyms                          |
  | `20261129011713` | biomarker_audit_20261127_27_drop_audit_tooling                            |

- **One replay adaptation.** `20261127031716` (merge duplicates) raised an exception when
  any of its duplicate or canonical names was missing as an active `biomarker_hub` row.
  Production held all of them, so the guard never fired there. A fresh database holds
  almost none (269 missing), so every Supabase Preview replay since 27 November aborted
  at that statement. The guard now reports a notice. Every later statement joins through
  the merge list and the active rows, so missing pairs match nothing. Production ran the
  original guard.

## Update, 16 December 2026: mid-December drift closed

Between 14 and 16 December, 17 migrations were applied to production through the
Supabase tool (`created_by` support@myhealthcheckup.co.uk) before any file reached this
repository. Two hand-written parity files reached the repository instead, under versions
production never recorded:

- `20261214040000_crux_control_fixes.sql` described `20261214032325` and `20261214032636`
  from the live definitions, not from the recorded statements.
- `20261214050000_crux_control_fixes_2.sql` described `20261214034310` and
  `20261214043659` the same way.

Both files are removed. Their versions also sorted after `20261214034442`, so a fresh
build created the MFA policies after the migration that rewrites them and ended in a
different state from production.

- **Seventeen production-only versions restored** (fifteen verbatim, two with the replay
  adaptations below). Each file carries the standard header and the md5 of the recorded
  statement. Each recorded statement was checked against that md5 before the file was
  written, and each verbatim body matches it byte for byte.

  | Version          | Name                                                   |
  | ---------------- | ------------------------------------------------------ |
  | `20261214032325` | crux_control_fixes_20261214                            |
  | `20261214032636` | edge_function_logs_retention_20261214                  |
  | `20261214034310` | alert_failed_cron_runs_20261214                        |
  | `20261214034442` | rls_aal_check_initplan_form                            |
  | `20261214034458` | drop_duplicate_edge_function_logs_index                |
  | `20261214034635` | system_health_check_single_pass_cron_lookup            |
  | `20261214034648` | index_security_scan_snapshots_and_scraper_alerts       |
  | `20261214040624` | drop_stale_backup_tables (adapted)                     |
  | `20261214043659` | remove_lola_from_shopify_prefetch_20261214             |
  | `20261216023436` | system_health_check_cron_window_by_runid               |
  | `20261216030325` | admin_policies_scope_to_authenticated                  |
  | `20261216030327` | move_mfa_policy_helper_to_private                      |
  | `20261216033056` | tests_master_normalise_sample_type                     |
  | `20261216033103` | drop_soc_incident_insert_trigger_20261216              |
  | `20261216033119` | clinical_mapping_admin_policies_scope_to_authenticated |
  | `20261216113753` | dedupe_catalogue_masters_20261216 (adapted)            |
  | `20261216113933` | unified_provider_tests_precomputed_listing             |

- **Three replay adaptations.**
  - `20261214040624`: `provider_test_image_backup_20261025` and
    `storage_cleanup_log_20261128` were created in production outside any migration, so
    their drops use `IF EXISTS`.
  - `20261216113753`: the two checks that required production's exact duplicate counts
    now report a notice instead of raising an exception.
  - `20261212060926` (committed on 12 December): its final REVOKE named the same two
    tables, so every build from this repository stopped there. It now revokes only the
    relations that exist. The adapted block was run against production inside a
    rolled-back transaction and revoked the other 17 relations without error.
    Production's result is identical.
- **Listing cache.** `20261216113933` serves `public.unified_provider_tests` from the
  materialised view `cache.unified_provider_tests_mv`. Statement triggers on
  `provider_tests`, `provider_test_mapping` and `provider_collection_fee_rules` record
  each change, and the pg_cron job `refresh-catalogue-cache` refreshes the copy within
  about a minute. The view keeps its 38 columns. Every role now reads exactly what anon
  read before: only `provider_test_mapping` rows with `availability_status = 'available'`
  feed the collection and review fields.
- **`20261216050000` catalogue_repair_and_dedupe_parity.** A hand-written parity file reached `main` on 16 December, and the Supabase GitHub integration applied it to production at 12:24:49 UTC (recorded with no `created_by`). Every statement was a no-op there: the trigger and its function were already gone, the dedupe found its backup tables and stopped, and job 46 was paused at that moment. Production recorded the version, so the file stays in `supabase/migrations` exactly as it ran. On a fresh build its last block pauses `promote-provider-tests-6h`, which is active in production.
- **Recorded here, not in any migration.**
  - On 14 December at 04:19 UTC a SQL editor script dropped the six
    `*_backup_20261127` tables created by `20261127031539` and replaced the
    `biomarker_category_map` admin policy with separate insert, update and delete
    policies for authenticated users. No version records it. A database built from this
    repository still has those six tables. Since 28 December `20261216030325` makes the
    same policy change on a fresh build.
  - `public.encryption_keys` (data): `mhc-pii-2026-01` is retired and `mhc-pii-2026-12`
    is active. The active key is the Vault secret `encryption_key`. This note was in the
    removed `20261214050000` file.
  - The catalogue repair after the 03:31 UTC promote run (20 mappings re-pointed, 9 deleted, 5 masters cleaned up) was a data change made directly in production at 03:53 UTC. Its record is in `admin_activity_log` (action `catalogue_repair_20261216`).
  - The pg_cron job `promote-provider-tests-6h` (job 46) was paused in production at 12:02 UTC on 16 December and resumed from Crux Control at 12:27 UTC (`admin_activity_log` action `resume_cron_job`). It is active in production.

Cause: changes applied straight to production again, then described by hand under new versions. The Supabase GitHub integration runs every migration file on `main` whose version production has not recorded, so a file marked "do not execute" still runs. A parity file must use the version production recorded, with the recorded statement restored verbatim. Never invent a version. The rule in the 28 September update stands: commit the migration file first, then apply it.

## Update, 28 December 2026: preview copies no longer call the live sync functions

- **New migration `20261228095038` mhc_sync_secret_requires_vault_entry.** `public.mhc_sync_secret()`
  raises an error when Vault has no `mhc_sync_secret`, or a blank one, instead of returning
  null. Since `20261127031202` the sync jobs send that value in a header, so a preview copy
  without the secret called production every six hours and got 401. With the secret present
  the result is unchanged.
- **One replay adaptation.** `20260930151340`, which first creates the function, now creates
  it with that same definition. A new migration never reaches a copy whose replay stops
  earlier; this file runs before the jobs start using the header. Production ran the
  original, never re-runs that version, and gets the definition from `20261228095038`.
  The original text is the committed file with
  `docs/preview-sync-secret-replay-2026-12-28.patch` reversed.
- **Existing copies** that already recorded `20260930151340` and stopped early get neither
  change. On 28 December the owner ran the function by hand on the pull request 100 copy,
  so that copy records no version for it. Other pull requests need `main` merged and their
  copy recreated.
- A fresh build still stopped at `20261216030325` after this change. The next section fixes it.

Before this commit the repository and production held the same 534 versions (md5
`fe62571fca969ac5daa14e450dca978a`). Test: `scripts/sql-tests/run-sync-secret.sh`.

## Update, 28 December 2026: fresh copies replay to the end and fetch no provider feeds

- **New migration `20261228101344` mhc_prefetch_shopify_feeds_requires_sync_secret.** The function
  calls `public.mhc_sync_secret()` first, so on a preview copy the job `mhc-shopify-prefetch`
  fails before it requests anything. Production sends the same eight requests as before, and
  the job fails loudly if the secret ever goes missing. Do not add `mhc_sync_secret` to a
  copy's Vault: that turns its jobs back on.
- **Three replay adaptations.** Production has recorded all three versions and never re-runs them.
  - `20261216030325`: the biomarker lock refused its change to
    `biomarker_category_map_admin_write`, so fresh builds stopped there. A block before the
    unchanged loop replaces that policy with the three admin policies production has had since
    14 December, unlocking with the database's own Vault key and locking again. It does nothing
    where the old policy is absent.
  - `20261014120000` and `20261214043659`: both define the feed function, so both carry the
    same check. A copy that stops at any version from `20261014120000` on is covered.
  - The originals are the committed files with `docs/preview-replay-policy-2026-12-28.patch`
    and `docs/preview-feed-fetch-replay-2026-12-28.patch` reversed.
- **Existing copies.** On 28 December the owner ran the feed function by hand on the pull
  request 100 and 93 copies, and the newer `mhc_sync_secret()` on 93 first. Neither copy
  records a version for it. Merge `main` into those pull requests so the copies continue.
- **Not covered:** a copy stopped at `20261005004752` or earlier still holds older jobs that
  call out without a secret.

Before this commit the repository and production held the same 535 versions (md5
`d46a2d0256025622db69e9341fd53e27`). Test: `scripts/sql-tests/run-preview-replay.sh`.

## Update, 28 December 2026: the manual price sync and the feed fetch share one page list

- **New migration `20261228103300` price_sync_one_feed_page_list.** The manual sync expected nine stored
  feed pages, but there have been eight since `20261214043659`. The pages now live in
  `public.mhc_shopify_feed_urls()`, which the fetch and the manual sync both read. The manual
  sync also fetches again when a page's last fetch left no readable copy, and starts no feed
  sync within two minutes of a fetch. `mhc_price_sync_jobs()` no longer marks Lola as reading a
  Shopify feed. The scheduled requests, owners and grants are unchanged.
- **No replay adaptation and no change to an existing migration.** The new fetch keeps the
  `mhc_sync_secret()` check, so preview copies still request nothing.

Before this commit the repository and production held the same 536 versions (md5
`0680d600df2eee4e4fa499f5afe91b45`). Test: `scripts/sql-tests/run-feed-list.sh`. Review:
`docs/price-sync-feed-list-review-2026-12-28.md`.

## Update, 29 December 2026: approved account access and sharing-history rules

- **New migration `20261229092700` protect_account_access_and_sharing_history.** Promotes
  `docs/access-rules-review-2026-12-29.sql`, explicitly approved by the owner, with its
  executable SQL and rollback unchanged. Active accounts retain profile edits and organisation
  access; suspended accounts lose both. Sharing history is set by the database, owners may revoke
  once but cannot erase history, and export-job updates remain server-only.
- **Handoff only:** the agent has not applied this migration to live. The Supabase GitHub
  integration applies it after the commit reaches GitHub; live verification follows separately.
  No existing migration, existing row or biomarker key is changed.
- **Test input:** `scripts/sql-tests/account-access.test.sql` now loads the final migration,
  through `scripts/sql-tests/run-account-access.sh`, on a throwaway database.
- **Verification:** all 17 SQL scenarios and 1,613 unit tests passed; secrets, RLS/grants,
  local migration inventory and automatic compilation checks passed. The approved executable
  SQL and commented rollback match the prior draft byte for byte.
- **Live check, 29 December 2026:** the integration applied it. Live and the repository hold the
  same 539 versions (md5 `63f71f0ba85a86391ad707379ea86764`). Both function bodies, the trigger,
  the policies and the table privileges on live match the migration (read-only check).

## Update, 31 December 2026: approved public ratings and categories read rules

- **New migration `20261231171300` limit_public_ratings_and_categories_reads.** Promotes
  `docs/access-rules-review-2026-12-31.sql`, explicitly approved by the owner, with its
  executable SQL and rollback unchanged. Public reads on `provider_ratings` return only scores
  with at least one review checked within the last 60 days; public reads on `categories` return
  only active rows while admins with two-step sign-in retain read access to all categories.
- **Handoff only:** the agent has not applied this migration to live. The Supabase GitHub
  integration applies it after the commit reaches GitHub; live verification follows separately.
- **Live check, 31 December 2026:** the integration applied it. The three policies on live match the
  migration, and signed-out reads return no hidden rating and no inactive category (read-only check).
  No existing migration, existing row or biomarker key is changed.
- **Test input:** `scripts/sql-tests/public-reads.test.sql` now loads the final migration,
  through `scripts/sql-tests/run-public-reads.sh`, on a throwaway database.

## Update, 2 January 2027: approved provider test score columns and biomarker products read rules

- **New migration `20270102114100` hide_provider_test_scores_and_inactive_products.** Promotes
  `docs/access-rules-review-2026-12-31-scores.sql`, explicitly approved by the owner after
  publishing commit `cf4a580b6`, with its executable SQL and rollback unchanged. Revokes public
  and authenticated read access to `trustpilot_rating`, `trustpilot_review_count` and
  `trustpilot_last_checked` on `provider_tests` via column-level grants, and limits public reads
  on `provider_biomarker_products` to active rows while admins with two-step sign-in retain read
  access to all rows.
- **Handoff only:** the agent has not applied this migration to live. The Supabase GitHub
  integration applies it after the commit reaches GitHub; live verification follows separately.
  No existing migration, existing row or biomarker key is changed.
- **Test input:** `scripts/sql-tests/public-score-columns.test.sql` now loads the final migration,
  through `scripts/sql-tests/run-public-score-columns.sh`, on a throwaway database.

## Update, 2 January 2027: approved provider-stated ratings schema and public read rule

- **New migration `20270102125200` provider_stated_ratings.** Promotes
  `docs/access-rules-review-2027-01-02-provider-stated-ratings.sql`, explicitly approved by the
  owner after publishing the provider-stated ratings pages, with its executable SQL and rollback
  unchanged. Adds `is_provider_stated`, allows nullable `source`, clears the three older
  Trustpilot-scraped scores from 09/11/2026, constrains stored scores to provider-stated values
  between 1 and 5 from `trustpilot`, `feefo` or `google` with a source page and check date
  (optional review count), and replaces the public read policy with
  `Public can read provider-stated ratings` (within 60 days, no review-count requirement).
- **Handoff only:** the agent has not applied this migration to live. The Supabase GitHub
  integration applies it after the commit reaches GitHub; live verification and the first refresh
  run follow separately.
- **Test input:** `scripts/sql-tests/provider-stated-ratings.test.sql` and
  `scripts/sql-tests/run-provider-stated-ratings.sh` now load the final migration and its rollback
  on a throwaway database.

## Update, 2 January 2027: approved 6 hour ratings schedule

- **New migration `20270102131122` provider_ratings_every_6_hours.** Promotes
  `docs/access-rules-review-2027-01-02-ratings-every-6-hours.sql`, explicitly approved by the
  owner after deploying `refresh-trustpilot-ratings` version 195, with its executable SQL and
  rollback unchanged. Moves the cron job `refresh-provider-ratings` from `50 2 * * *` to
  `52 */6 * * *` and corrects the table comment on `provider_ratings`.
- **Handoff only:** the agent has not applied this migration to live. The Supabase GitHub
  integration applies it after the commit reaches GitHub; live verification follows separately.
- **Test input:** `scripts/sql-tests/run-ratings-schedule.sh` now loads the final migration and its
  rollback on a throwaway database.

## Update, 2 January 2027: approved review score listings

- **New migration `20270102165200` review_score_listings.** Promotes
  `docs/access-rules-review-2027-01-02-review-listings.sql`, explicitly approved by the owner after
  deploying `refresh-trustpilot-ratings` with the listing link rule, with its executable SQL and
  rollback unchanged. Adds `listing_url`, `hidden_at` and `hidden_reason` to `provider_ratings`,
  clears the four stored scores until the next check, limits public reads to scores with a listing
  that no admin has removed, and adds two functions for admins with two-step sign-in.
- **Handoff only:** the agent has not applied this migration to live. The Supabase GitHub
  integration applies it after the commit reaches GitHub; live verification follows separately.
- **Test input:** `scripts/sql-tests/run-review-listings.sh` now loads the final migration and its
  rollback on a throwaway database.

## The numbers

Measured 14 September 2026 against `supabase_migrations.schema_migrations`
(393 applied versions) and `supabase/migrations/*.sql` (279 committed files).

| Set                                               | Count |
| ------------------------------------------------- | ----- |
| Applied and committed                             | 267   |
| Applied with no committed file                    | 126   |
| — of which timestamp near-misses (`+1s` CLI skew) | 12    |
| — of which true orphans                           | 114   |
| Committed but never applied                       | 0     |

Classification of the 114 true orphans, taken from the `statements` array that
`schema_migrations` stores alongside each version:

| Class                                    | Count | Disposition                           |
| ---------------------------------------- | ----- | ------------------------------------- |
| A — `CREATE TABLE`                       | 4     | Backfill a marker file                |
| B — `ADD COLUMN`                         | 8     | Backfill a marker file                |
| C — destructive (authorised at the time) | 1     | Backfill a marker file                |
| D — RLS / grant / security               | 17    | Backfill a marker file                |
| E — function / trigger                   | 3     | Backfill a marker file                |
| F — index                                | 1     | Backfill a marker file                |
| G — view                                 | 7     | Backfill a marker file                |
| H — cron                                 | 3     | Backfill a marker file                |
| I — catalogue DML only                   | 62    | **Excluded by policy — see below**    |
| Z — other / mixed                        | 8     | Classify individually during backfill |

"Schema-bearing" in the worklist means classes A + B + C (13). "Security orphans"
means class D (17).

Every orphan row carries `version`, `name`, `created_by` and the complete
`statements` array. This is the site owner's own work, applied through the Lovable
migration tool and never written back as files. It is not unattributed out-of-band SQL.

**Material finding:** the `biomarker_canonical_phase1…phase4` sequence of 29 August is
uncommitted and is a partial early implementation of the Phase 3 biomarker ontology —
`biomarker_hub` made canonical, 18 case-duplicate pairs resolved, LOINC and SNOMED
relinked by id, a taxonomy mapping table added, `provider_test_biomarkers` created.
Phase 3 starts further along than the plan assumes.

## Policy

1. **Routine catalogue DML is excluded from schema version control.** The 62 class-I
   orphans are provider-catalogue maintenance — junk-row cleanup, category
   normalisation, deduplication, price and stock corrections. They describe no schema
   and replaying them against a moved-on catalogue would be actively harmful. They
   remain fully auditable in `schema_migrations.statements`. This exclusion is
   deliberate: pretending data maintenance belongs in schema history guarantees the
   drift recurs.
2. **Schema-bearing and security changes are reproducible from the repository alone.**
   Classes A–H are backfilled as _marker_ files containing the verbatim recorded
   statements wrapped so they are no-ops against the live database, never as
   re-executable DDL.
3. **Backfill is a separate, reviewed change.** It is not bundled with feature work, and
   it happens after the parity enforcement below is proven to work.
4. **Timestamp near-misses are corrected metadata-only**, the same way as the
   2026-07-05 pass recorded in `docs/MIGRATION_HISTORY.md`, with a backup snapshot
   taken first. All 12 postdate that reconciliation, so the cause was never removed,
   only cleared once.

## Correction, 31 December 2026: a header that says "NOT APPLIED"

`20261206073000_mfa_read_gates_and_retention_lockdown.sql` opens with "NOT APPLIED.
Drafted by Lovable on 06/12/2026 for Claude to review and apply." It was applied:
`supabase_migrations.schema_migrations` holds the version, the four MFA read policies
exist, and `authenticated` has no INSERT, UPDATE or DELETE on `audit_retention_policy`.
The file stays as it is, because an applied migration is kept verbatim.

Copies kept on purpose, read on 31 December 2026:

| Copy                                                                                                                                        | Rows            | Why it stays                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `supabase_migrations.schema_migrations_backup_20260705`, `_v2`, `_v3`                                                                       | 248, 250, 252   | They hold 182, 2 and 1 versions that `schema_migrations` no longer has. Dropping them would lose the only record of those. |
| `private.tests_master_dupes_backup_20261216`, `provider_test_mapping_dupes_backup_20261216`, `tests_master_dupes_plan_20261216`             | 167, 172, 136   | The way back from the merge of duplicate tests of 16 December.                                                             |
| `private.collection_data_before_20261229`, `master_categories_20261229`, `duplicate_masters_20261229`, `duplicate_master_mappings_20261229` | 694, 62, 29, 12 | The way back from the catalogue changes of 29 December.                                                                    |

They are not in `audit_retention_policy`, so no job deletes them. Drop one only by a
migration, after the owner has signed off the change it can undo.

## Enforcement (implemented 14 September 2026)

The previous CI could not detect drift at all. Two independent holes:

- `.github/workflows/migration-parity.yml` gated the remote diff on
  `if: ${{ secrets.SUPABASE_DB_URL != '' }}`. GitHub does not expose the `secrets`
  context to step-level `if`, so the condition never evaluated truthy, the remote half
  never ran, and the job still reported green.
- The `pull_request` trigger was path-filtered to `supabase/migrations/**`, so a
  migration applied through the tool without a file touches no path and opens no PR.

Both are now fixed:

| Change                                                                                                                                                                                                                                                 | File                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| Secret moved to job-level `env`; steps test `env.SUPABASE_DB_URL != ''`                                                                                                                                                                                | `.github/workflows/migration-parity.yml`        |
| Explicit warning annotation when the secret is absent, so a skipped remote check is visible rather than silent                                                                                                                                         | same                                            |
| Daily `schedule` trigger plus `workflow_dispatch`, so drift cannot hide behind path filters                                                                                                                                                            | same                                            |
| Remote comparison extracted from inline bash into a reviewable script that exits non-zero when `SUPABASE_DB_URL` is missing                                                                                                                            | `scripts/check-remote-migration-parity.mjs`     |
| Comparison logic isolated, pure and auditable, with the `+1s` skew tolerance stated as an explicit, narrow rule (trailing version only, exactly one second, no other difference — and reported in the log when applied rather than silently swallowed) | `scripts/lib/migration-parity-core.mjs`         |
| Fixture self-test proving the checker fails on deliberate drift, passes on identical sets, tolerates only the documented skew, and rejects malformed versions — run in CI, no production access                                                        | `src/lib/ci/__tests__/migration-parity.test.ts` |

Fixture self-test result, 14 September 2026: 8 tests passed.

## Still outstanding

- Backfill the 13 schema-bearing and 17 security marker files (plus the 8 class-Z
  after individual classification).
- ~~Correct the 12 near-miss versions, backup first.~~ Done 24 September 2026, repository-side
  only (no production write): each real migration file was renamed to the version
  `schema_migrations` recorded for it (its `name` column already pointed at that file), and
  the placeholder reconciliation marker at that version was removed. Checked against the
  live version list with `compareMigrationSets`: `ok: true`, 0 missing either side, 33
  excluded-by-policy versions correctly uncommitted.
- Confirm the remote check goes red against a real injected orphan once
  `SUPABASE_DB_URL` is configured in repository secrets. Until that secret exists, CI
  emits a warning and the remote half is genuinely not verified.
