# Manual price sync: one list of feed pages, review 28/12/2026

**Status: draft, nothing applied.** No file in `supabase/migrations` was added or edited for this.

| File | Purpose |
| --- | --- |
| `docs/price-sync-feed-list-review-2026-12-28.sql` | The draft migration |
| `scripts/sql-tests/run-feed-list.sh`, `feed-list.test.sql` | Throwaway-database test |

## Fault

`admin_request_price_sync` refetches the feeds when fewer than nine pages are stored. Since
`20261214043659` removed Lola there are eight, so every manual sync of a Shopify provider
fetches all eight again and waits two minutes. Reproduced in the test. Prices are not affected.

## Draft

- New `mhc_shopify_feed_urls()` holds the eight pages. Only `service_role` and the owner can call it.
- `mhc_prefetch_shopify_feeds()` loops over that list. Its secret check from `20261228101344` stays.
- `admin_request_price_sync()` checks each listed page. It refetches if any is missing or over 100 minutes old, then waits two minutes as now.

A row left behind by a provider that has gone is ignored. Under a plain count it could stand in
for a missing page, or its age could force a refetch every time. To add or remove a page later,
change the list function only.

Owners, grants, the cron job and the eight requests are unchanged.

## Tested

Fresh pages reused; exactly 100 minutes reused; one second over refetched; one old page; one
missing page; none stored; leftover pages; a provider joining and leaving by changing the list
alone; no page URL in any other function; the missing-secret error; and the full price sync
suite with its page count changed to eight.

## One effect to know about

A manual sync started seconds after another one reuses pages that may still be arriving. The
sync asks Shopify directly first and reads the stored page second, so it could fail if Shopify
refuses and the page has not landed. This is how it worked before 14 December; the fault has
hidden it since. "Sync all" is not affected.

## Apply order, after approval

1. Confirm live has recorded `20261228101344`.
2. One commit to `main`: the draft as one new migration, the test pointed at it, `run-price-sync.sh` and `price-sync.test.sql` moved to the current eight pages, and `docs/MIGRATION_RECONCILIATION.md` updated.
3. The GitHub integration applies it. Expect 537 recorded versions, if nothing else is added first.
4. Check live: the three definitions, owners and grants, then the next scheduled feed fetch. A manual Clinilabs sync within 100 minutes of a feed fetch should start at once.

No replay adaptation is needed: copies already refuse the fetch without the secret.
