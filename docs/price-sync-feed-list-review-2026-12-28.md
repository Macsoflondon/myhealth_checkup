# Manual price sync: one list of feed pages, review 28/12/2026

**Status: approved 28/12/2026 with the owner's corrections.** Committed as migration `20261228103300`. The
Supabase GitHub integration applies it, and the live check follows separately.

| File                                                                   | Purpose                                 |
| ---------------------------------------------------------------------- | --------------------------------------- |
| `supabase/migrations/20261228103300_price_sync_one_feed_page_list.sql` | The migration                           |
| `docs/price-sync-feed-list-review-2026-12-28.sql`                      | The same SQL, kept as the reviewed text |
| `scripts/sql-tests/run-feed-list.sh`, `feed-list.test.sql`             | Throwaway-database test                 |

## Fault

`admin_request_price_sync` refetched the feeds when fewer than nine pages were stored. Since
`20261214043659` removed Lola there are eight, so every manual sync of a Shopify provider
fetched all eight again and waited two minutes. Prices were not affected.

## Fix

- New `mhc_shopify_feed_urls()` holds the eight pages. Only `service_role` and the owner can call it.
- `mhc_prefetch_shopify_feeds()` loops over that list. Its secret check from `20261228101344` stays.
- `mhc_price_sync_jobs()` no longer marks Lola as reading a Shopify feed. Its sync reads its own site.
- `admin_request_price_sync()` checks each listed page and fetches all of them again when one:
  - was never requested
  - was requested over 100 minutes ago
  - was requested over two minutes ago and has no reply the syncs can read (status 200, JSON)
- A sync that reads a feed starts two minutes after the newest fetch, whoever asked for it, or at
  once if that time has passed.

The first draft checked age only. It could reuse a page whose fetch had failed, start a sync
before new pages arrived, and make Lola wait for feeds it does not read.

The `case` in the reply check matters. It opens a stored reply only when the id matches. Calling
`mhc_feed_page()` there took one to three seconds a page on live, and admin requests stop at eight.

A row left behind by a provider that has gone is ignored. To add or remove a page later, change
the list function. If the provider's sync starts or stops reading a feed, change its mark in
`mhc_price_sync_jobs()` too. The test fails when the two disagree.

Owners, grants, the cron job and the eight scheduled requests are unchanged.

## Expected definitions

`md5(prosrc)` in `pg_proc`, checked on the throwaway database:

| Function                     | md5                                |
| ---------------------------- | ---------------------------------- |
| `admin_request_price_sync`   | `79aabec8118a1f4018cbbf9943bb4cef` |
| `mhc_price_sync_jobs`        | `9784a35fa27c45df19c47926fcf26696` |
| `mhc_prefetch_shopify_feeds` | `18e0515389c6f838e71aee2b7474d3de` |
| `mhc_shopify_feed_urls`      | `5e2a5730a28053f54920dd3be44ff022` |

## Live check, after the integration has run

1. Expect 537 recorded versions, with `20261228103300` the only new one.
2. Compare the four definitions with the table above, and check owners and grants.
3. Check the next scheduled feed fetch. After it, a manual Clinilabs sync should start at once if all
   eight replies are good.

No replay adaptation is needed: copies already refuse the fetch without the secret.
