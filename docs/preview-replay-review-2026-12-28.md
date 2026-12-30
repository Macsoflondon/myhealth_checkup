# Preview copies: replay stop and feed fetches, review 28/12/2026

**Status: approved 28/12/2026.** Step 1 committed: both patches, and draft 2 as `20261228101344`. The GitHub
integration applies it, then the live check (step 3) follows. The owner ran the feed function by hand on
the pull request 100 and 93 copies. The text below is the review as approved.
Follows `docs/preview-sync-secret-review-2026-12-28.md`. Migration `20261228095038` is live.

| File                                              | Purpose                                                                    |
| ------------------------------------------------- | -------------------------------------------------------------------------- |
| `docs/preview-replay-policy-2026-12-28.patch`     | Draft 1: replay adaptation of `20261216030325`                             |
| `docs/preview-feed-fetch-review-2026-12-28.sql`   | Draft 2: new migration for live and existing copies                        |
| `docs/preview-feed-fetch-replay-2026-12-28.patch` | Draft 2: replay adaptation of `20261014120000` and `20261214043659`        |
| `scripts/sql-tests/run-preview-replay.sh`         | Rebuilds from every migration on a throwaway PostgreSQL 17 and checks both |

## Draft 1: fresh copies stop at 20261216030325

Cause confirmed. A full replay of the committed files stops at that version, on
`biomarker_category_map_admin_write`, as the pull request 100 copy did.

The adaptation adds one block before the unchanged loop. If the old policy exists, it
unlocks with the copy's own Vault key, replaces the policy with live's insert, update and
delete policies, and locks again. Otherwise it returns before reading the key.

Live is untouched: it has recorded this version, so the file never runs there, and live has
no `_admin_write` policy, so the block would do nothing. No live migration is needed.

The change is in the file that stops, not in `20260829113822` where the policy is created,
because an existing copy that stopped here can then continue.

## Draft 2: mhc-shopify-prefetch runs on copies

`mhc_prefetch_shopify_feeds()` needs no secret. The draft adds one line at the start:
`perform public.mhc_sync_secret();`. A copy has no such Vault entry, so the job raises before
requesting anything. On live the same eight requests go out. If the secret were missing or
blank there, the job fails with `Missing Vault secret: mhc_sync_secret`, and
`alert-failed-cron-runs` reports failed jobs. The six-hourly syncs need the same secret, so
this adds no new thing to maintain. Do not add `mhc_sync_secret` to a copy's Vault: that
would turn its jobs back on.

Two older files define the function, and the second replaces the first, so both carry the
check. A copy that stops at any version from `20261014120000` on is covered.

### Every other scheduled job

The test runs every active job after each migration from `20261014120000` on, and counts
queued requests. With the drafts, none queues any. Without them, only the feed job does.

- Jobs using `call_edge_with_service_role` or `call_edge_with_automations` raise without their secret.
- The 16 sync jobs raise through `mhc_sync_secret()`, except on a copy that still has the old function.
- `system-health-check` rolls back, as reported on both copies. The earlier review said it reached the live site; that was wrong and is corrected there.
- `alert-failed-cron-runs` raises. The `cron_run_log` trigger skips its call without `service_role_key`.
- `mhc-manual-runs` sends only rows an admin queued on that copy, and those need the sync secret.
- No database extension or trigger offers another way out.

Not covered: a copy that stopped at `20261005004752` or earlier would still hold older jobs
that call out without a secret. The replay passes that point without error, so these drafts
leave those files alone.

## Later migrations

All 535 files run in order, including the 11 after `20261216030325`,
with no failure. Files from `20261216030325` on run as a `postgres` role that is not a
superuser, as on Supabase.

The manual price sync suite also passes with the adapted files. It loads the October feed
list, which had nine pages. With the draft SQL, which has live's eight, it passes only after
changing nine to eight in both the test and `admin_request_price_sync`, because of the live
fault below.

No later migration was left unrun. What this cannot show:

- **Real data.** `20261216033056`, `20261216050000` and `20261216113753` clean up catalogue rows. They ran, but only on the rows migrations create.
- **Platform versions.** Vault, pg_net and `index_advisor` are stand-ins. The `auth`, `storage` and `realtime` schemas are minimal. pgroonga and pg_cron are close versions, not the hosted ones.
- **Supabase's own runner.** The first copy built after the change is the final check.

## Separate live fault, not in these drafts

`admin_request_price_sync` treats the stored feeds as incomplete below nine pages. Since
`20261214043659` removed Lola there are only eight, so every manual sync of a Shopify provider
fetches all eight again and waits two minutes, even when the copy is fresh. Prices are not
affected. Draft fix: `docs/price-sync-feed-list-review-2026-12-28.md`.

## Apply order, after approval

1. One commit to `main`: apply both patches, add the draft SQL as one new migration, update `docs/MIGRATION_RECONCILIATION.md`, and point the test at the final files.
2. Let the GitHub integration apply the new migration to live. Expect 536 recorded versions and nothing else new.
3. Check live: definition, owner, grants, and the 17:58 UTC feed fetch (or the next one) with eight requests answered.
4. Merge `main` into pull requests 100 and 93, then check that each copy finishes and its feed job fails with the missing secret. Recreate a copy that does not continue.

Until step 4, running the draft SQL by hand on each copy stops its feed fetches. A copy with
the old `mhc_sync_secret()` needs that function replaced first, because the old one returns
null instead of raising.
