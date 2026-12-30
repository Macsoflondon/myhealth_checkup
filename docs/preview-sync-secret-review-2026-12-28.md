# Preview copies calling the live sync functions: review, 28/12/2026

**Status: approved 28/12/2026.** Step 1 done by the owner. Step 2 committed as `20261228095038` plus the adaptation of `20260930151340`. The GitHub integration applies the migration; the live check (step 3) follows. The text below is the review as approved.

## Cause: confirmed

- Live `edge_function_logs`, 23/12 12:00 to 28/12 06:34 UTC: 300 refusals (401) labelled `cron` across the seven logged functions, 60 a day, starting with the 12:00 cycle on 23/12.
- Live `cron.job_run_details` over the same 20 cycles: 320 runs of the 16 jobs, all succeeded, matching the 200 responses. So the refusals come from a second database.
- `mhc-edge` is the 16th job. Its function writes no log row, so a copy really makes 64 calls a day.
- `public.mhc_sync_secret()` returns null with no Vault entry. `net.http_request_queue.url` is `not null`; `headers` content is not checked.
- Throwaway database, today's migrations, no secret: 0 of 14 jobs sent before `20261127031202`; 16 of 16 sent after `20261127031202` and `20261127213546`.
- Not checked directly: the pull request 100 copy itself (no access from here).

## Draft

| File                                               | Purpose                                                                                         |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `docs/preview-sync-secret-review-2026-12-28.sql`   | New migration: the function raises when the secret is missing or blank                          |
| `docs/preview-sync-secret-replay-2026-12-28.patch` | Same definition as a replay adaptation of `20260930151340`, where the function is first created |
| `scripts/sql-tests/run-sync-secret.sh`             | Throwaway-database test of both                                                                 |
| `src/lib/__tests__/mhc-auth.test.ts`               | `mhc-auth.ts` refuses when the function raises. The helper needs no change                      |

### Why two places

A replay runs in version order. A new migration never reaches a copy that stops earlier; the adapted `20260930151340` does, because it runs before the jobs start using the header. This follows the replay adaptation precedent in `docs/MIGRATION_RECONCILIATION.md` (for example `20261127031716`): the header says what differs and keeps the md5 of the recorded statement. Production has recorded that version, so it never re-runs it.

The new migration gives production the same definition, so the repository still rebuilds production exactly. It also reaches existing copies that finished their replay.

Neither reaches the pull request 100 copy as it stands: it has already recorded `20260930151340` and stops before anything new.

### Effect if the live secret ever went missing

Today the jobs send an empty header and get 503. After the change each job fails in the database, which `alert-failed-cron-runs` emails. The manual sync button returns an error instead of queueing. In a copy the failure alerts cannot leave either, because they need `service_role_key` from Vault.

## Separate problems, not in this draft

1. **Every fresh copy stops at `20261216030325`.** It changes a policy on `biomarker_category_map`, which the biomarker lock refuses. Reproduced with the real policy, lock and migration. Production passed because that policy had already been replaced by hand on 14/12. Adding the table to that file's exclusion list would be a second replay adaptation; later files have not been replayed.
2. **Corrected 28/12/2026.** This said each copy's health check reached the live site. It does not: every run on the pull request 100 and 93 copies fails with `Missing Vault secret: service_role_key`, so its requests roll back. The job that does call out is `mhc-shopify-prefetch`; see `docs/preview-replay-review-2026-12-28.md`.

## Apply order, after approval

1. Stop the noise now: delete the pull request 100 preview copy in Supabase, or run the draft SQL once in that copy's SQL editor (check the project ref is not `clvuioagsgfadynuvodj`).
2. In one commit to `main`: add the draft as `supabase/migrations/<new version>_mhc_sync_secret_requires_vault_entry.sql`, apply the patch to `20260930151340`, record both in `docs/MIGRATION_RECONCILIATION.md`, and point the test at the migration files. The GitHub integration runs only the new version on production.
3. Check production: definition, grants, recorded version, and the next six-hourly cycle.
4. Merge `main` into every open pull request, then recreate its preview copy. A copy built from an older branch still has the old function.

Rollback for production is at the end of the draft SQL.
