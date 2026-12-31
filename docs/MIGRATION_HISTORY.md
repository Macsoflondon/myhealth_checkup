# Migration history

Supabase migration history for this project (`clvuioagsgfadynuvodj`) was reconciled on **2026-07-05**. This document explains the shape of the history so future migrations run cleanly and how to handle drift if it reappears.

## Ground truth

- **Repo**: every migration is a `.sql` file under `supabase/migrations/` named `YYYYMMDDHHMMSS_<slug>.sql`.
- **Remote**: every applied migration is a row in `supabase_migrations.schema_migrations` (columns: `version`, `name`, `statements`).
- **Invariant**: for every file there is exactly one remote row whose `version` matches the 14-digit prefix of the filename, and vice-versa.

CI enforces the invariant via `.github/workflows/migration-parity.yml`, which runs `scripts/check-migration-parity.mjs` (the files' shape) and `scripts/check-remote-migration-parity.mjs` (the files against production) on every pull request that touches `supabase/migrations/**`, on `main` and each day.

## History (pre-2026-07-05)

Two systematic drifts had accumulated between the two sides:

1. **+1 second drift** (~180 migrations, Sept 2025 – Jun 2026). Lovable/Supabase CLI stamped the `schema_migrations.version` one second before the file's filename timestamp. Same SQL, different key.
2. **+12 hour drift** (~10 legacy files pre-Oct 2025). Old files were written with local (BST) timestamps while remote stored UTC.

Both were resolved on 2026-07-05 with a metadata-only migration that updated `schema_migrations.version` to match the repo filename. **No SQL was re-executed.** A snapshot of the pre-change table was saved to `supabase_migrations.schema_migrations_backup_20260705` for one-shot rollback.

In addition, **18 remote-only "orphan" migrations** (applied out-of-band via CLI or dashboard) were backfilled as no-op marker files in the repo. Their original DDL remains in `supabase_migrations.schema_migrations.statements`.

### 2026-07-05 (second pass)

Two additional +1s-drifted pairs added during that day's security-fix and reconciliation turns were realigned the same way (metadata-only, snapshot in `supabase_migrations.schema_migrations_backup_20260705_v2`). Aligned pairs after this pass: **251**.

### Known residual: trailing +1s drift on the newest migration

Every `supabase--migration` call recorded via the Lovable/Supabase CLI stamps the remote `version` roughly 1 second _before_ the repo filename is saved. Fixing this with another metadata update immediately reintroduces the same 1s gap on the fix migration itself — the pattern is asymptotic. We therefore accept a **single trailing pair** where the newest remote `version` is exactly `filename_prefix + 1s`. The CI parity check in `.github/workflows/migration-parity.yml` explicitly tolerates this single-row case and fails on any other drift. As soon as another migration is pushed, the previous trailing drift is fixed by the next reconciliation.

## Rules going forward

### 1. Never edit a migration file after it has been pushed

Migration files are append-only. If you need to change something, write a new migration.

### 2. Only apply migrations via the migration tool

Do not run ad-hoc SQL against production. Anything applied outside the migration flow becomes an orphan and re-introduces drift. If you must (recovery / hotfix), immediately create a marker file — see below.

### 3. When production has a migration the repository lacks

Commit the statements production ran, word for word, as `supabase/migrations/<version>_<name>.sql` with the version and name production recorded. They are in `supabase_migrations.schema_migrations.statements`. Production has that version, so it never runs the file again. A preview copy does run it, and an empty marker in its place would build a different database. `docs/MIGRATION_RECONCILIATION.md` lists the files restored this way.

### 4. When production overtakes a pull request

A migration that production applied while a pull request was open can sort after the pull request's own. Those would then run out of order, so the parity check fails and prints one `git mv` line for each file. Run the lines, search the repository for the old numbers, and push. Never rename a file production has applied.

In a script or a test, find a migration by the words in its name (`ls supabase/migrations/*_<words>.sql`). Its number can still change until it is merged.

### 5. Rollback of the 2026-07-05 reconciliation

Metadata-only, reversible from the snapshot:

```sql
BEGIN;
TRUNCATE supabase_migrations.schema_migrations;
INSERT INTO supabase_migrations.schema_migrations
  SELECT * FROM supabase_migrations.schema_migrations_backup_20260705;
COMMIT;
```

The snapshot table can be dropped after ~30 days of stable operation:

```sql
DROP TABLE supabase_migrations.schema_migrations_backup_20260705;
```

## Detecting drift locally

```bash
node scripts/check-migration-parity.mjs
SUPABASE_DB_URL='<production, read only>' node scripts/check-remote-migration-parity.mjs
```

The first reads the files alone. Only the second can find drift.
