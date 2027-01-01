# AI OS dashboard (Crux Control)

_Last updated 2026-12-31._

The AI OS is the rebuilt Crux Control admin portal at `/control`, and since
18 October 2026 the only admin dashboard. It keeps every existing Crux Control
section, adds a plugin layer that pulls clicks, traffic and revenue data into
one place, and holds the pages that used to sit under `/admin/*`. Access needs
the admin role with an MFA (AAL2) session, the same gate as before. Sign in at
`/admin/login`; it lands you on `/control`, and `/control` sends signed-out
visitors back to it.

Old `/admin/<page>` links redirect to `/control/<page>` (same slug, through
`src/routes/admin.$section.tsx`), and `/admin` redirects to `/control`. Only
`/admin/login` and `/admin/recovery` remain as their own pages.

On 16 October 2026 the site owner chose not to connect Stripe, Awin or
Metricool, so the dashboard no longer offers those plugins, the Social media
section or the Stripe and Awin panels on Revenue. `/control/social` now falls
back to the Command centre like any unknown section. Affiliate revenue comes
from CSV imports only.

## Sections

| Group      | Section                                                                                 | Source                                                                                 |
| ---------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Command    | Command centre (`/control/command`, the default)                                        | Every source below, plus the AI briefing                                               |
| Growth     | Provider clicks (`/control/clicks`)                                                     | `affiliate_clicks` via `os_clicks_summary` (live)                                      |
| Growth     | Traffic and search (`/control/traffic`)                                                 | GA4 and Search Console plugin snapshots                                                |
| Growth     | Revenue (`/control/revenue`)                                                            | `affiliate_conversions` (CSV imports on `/control/affiliate`) via `os_revenue_summary` |
| Growth     | Affiliate imports (`/control/affiliate`)                                                | CSV import of network reports into `affiliate_conversions`                             |
| Catalogue  | Test catalogue, price sync, test mapper, test upload, biomarker audit and validation    | Former `/admin/*` pages; price sync runs the `mhc-*` jobs                              |
| Operations | Platform health, live metrics, crawls, automations, audits, providers, logs, alerts     | Unchanged Crux Control sections                                                        |
| Operations | Ops status, performance, SEO status, clinical safety, change log                        | Former `/admin/*` pages, unchanged behaviour                                           |
| Security   | SOC Watch, audit console, alert routing, encryption status, security diff, data sharing | SOC Watch section plus former `/admin/*` pages                                         |
| System     | Plugins (`/control/plugins`), search, export                                            | Plugin manager, sync history                                                           |

Since 18 October 2026 the Price sync section (`/control/scrapers`) and the
Crawls section run the live `mhc-*` price sync by hand through
`admin_request_price_sync()`, which queues the same jobs pg_cron runs every six
hours, with the same spacing. `/control/data-refresh`, which ran the older
per-provider scrapers, redirects to `/control/scrapers`. See CLAUDE.md.

`/control/analytics` now redirects to `/control/clicks`. The old analytics
section read raw `funnel_events` in the browser (capped at 1,000 rows) and
counted automated clicks as real ones.

The 7d / 28d / 90d range picker sets `?range=` so a link reproduces the view.
Windows are Europe/London calendar days ending today. Third-party data ends at
its own latest complete day (GA4: yesterday; Search Console: two to three days
ago), and each panel says which window it shows.

## How data flows

```
 visitor click ──► /api/public/affiliate-click ──► affiliate_clicks ─┐
 CSV import (/control/affiliate) ────────────────► affiliate_conversions ─┤
                                                                     ├─► os_clicks_summary / os_revenue_summary (RPC, admin + MFA)
 pg_cron (hourly :23) ─► os-plugins edge function ─► adapters ─► GA4, Search Console, site status
                                                     ├─► os_plugin_snapshots (latest normalised payload per dataset)
                                                     └─► os_plugin_sync_log (every attempt, 90 days)
 dashboard ─► RPCs + one snapshots query (React Query cache) ─► sections
```

The browser never calls a third-party API. Pages read pre-aggregated RPC
results and one indexed snapshots query, which keeps them fast.

## Accuracy rules

- **Qualified clicks.** A click is excluded from qualified clicks when
  `traffic_flag` is set at ingest (`headless` automation browser, `bot`
  crawler, `burst` fast clicking from one address,
  `offsite` a click that did not come from one of our pages), or when it falls inside a 120-second span holding 10 or more
  clicks on the same page (reason `sweep`). Excluded clicks stay in the raw
  totals, and the Clicks section lists each page sweep.
- **Click limits.** The database function `affiliate_click_admit` decides what
  happens to each click. The numbers live in
  `src/lib/affiliate/click-redirect.ts` and the Clicks screen reads them from
  there. An address past 20 clicks in ten minutes
  (`AFFILIATE_CLICKS_PER_WINDOW`) has its clicks recorded as `burst`. Past 200
  in ten minutes (`AFFILIATE_ADDRESS_CAP`), or past 600 recorded in an hour
  from all addresses (`AFFILIATE_HOURLY_CAP`), a click is not recorded and is
  in neither total. The visitor reaches the provider in every case. Each time
  a cap is reached, `affiliate_click_cap_hits` keeps when and how many clicks
  were not recorded, and the Clicks screen shows it. An IPv6 visitor is
  counted by network (the first 64 bits), because one device can use any
  number of addresses inside it.
- **Why page sweeps are left out.** The 180 clicks on
  `/provider/lola-health` between 02:02 and 02:05 UTC on 4 October 2026 (one
  session clicking every Lola Health test) are the reason for this rule;
  against production data the rule separates exactly those 180.
- **Ingest labels.** `/api/public/affiliate-click` reads the user agent, the
  page path and the browser's origin headers to set `traffic_flag`, and the
  client address to count against the limits. It keeps the page path and a
  keyed hash of the address (in `affiliate_click_rate_limits`, deleted after an
  hour by the next counted click or by the hourly clean-up), and discards the
  rest.
- **Syncs.** `os_begin_plugin_sync` opens a `running` row in
  `os_plugin_sync_log` before a sync starts, and refuses a second one for the
  same plugin until the first ends. The hourly job gets 502 with one sentence
  when a plugin could not do its work, or worked before and has lost a
  credential. A plugin nobody connected is left out, and an address that is
  down is a result of the site check, not a failed job.
- **Comparisons.** Each change figure compares the window with the same
  number of London calendar days before it (`os_previous_window`). While the
  current window is still running, the previous one stops at the same London
  time of day, so a part day is never set against a full one.
- **Revenue.** Reversed conversions are shown but never counted. Commission is
  what the network reports, not cash received. Commission never affects
  ranking.
- **Network conversion sync.** No plugin calls
  `os_upsert_network_conversions` since the Awin plugin was removed on
  16 October 2026. The RPC stays in the database for a future network sync,
  and any rows with `source = 'awin'` still count. It stores each synced
  transaction once, under the provider it maps to. A row with the same
  reference under another provider is treated as a stale copy and deleted
  when it came from the same network, or from a CSV import dated within two
  days of the sale. Rows from other networks, and CSV rows further apart, are
  kept. That covers an advertiser mapped after its first sync
  (stored as `awin-12345`) and a CSV import of the same sale. The sale is
  then stored under the provider it now maps to. Since migration
  `20261011150000`, the click link survives the move. The row takes the
  incoming `click_ref` when it is one of our clicks, otherwise the click
  already stored on it, otherwise the click from a deleted copy. If more than
  one deleted copy has a click, the one closest in time to the sale gives it,
  and the lower click id settles a tie. Before that migration, the copy's
  click was lost, so a sale whose synced row had no click of its own showed as
  unattributed. A carried click counts
  towards the sync's "Matched to a click". The Revenue section's attributed
  figure uses the same click test but leaves out reversed sales.
- **Snapshots.** Every payload records when it was fetched; every panel shows
  the source, the window and the age of the data.
- **AI briefing.** An admin presses **Write a briefing** on the Command centre.
  The `os-plugins` function then sends the dashboard's figures (facts) and
  rule-based insights to Claude (`claude-sonnet-5-6`) through the shared client
  in `_shared/claude.ts`. Each returned point must cite fact ids, and every
  number in it must match a number in the facts it cites. Points that fail are
  dropped and counted. The result is stored with its figures in
  `os_plugin_snapshots` (`ai_briefing`, `brief_7d`, `brief_28d` or
  `brief_90d`). Opening the page only reads that copy, so a visit spends no AI
  credits. A briefing is shown for 6 hours; after that the rule-based insights
  return. A second request within 10 minutes gets the same briefing, and the
  page says so. A paid attempt that gave no briefing is kept as
  `brief_attempt_<range>` and holds the next one back for the same time.
  Page paths come from visitors, so a path that is not a plain site path
  reaches the briefing as "an unlisted page", and the prompt tells Claude to
  treat every value as data.

## Connecting plugins

Open **Plugins** (`/control/plugins`). Each card shows what the plugin needs,
its status and its last sync. Credentials typed there go to Supabase Vault
through `os_set_plugin_secret` and cannot be read back by the browser. A value
set as an edge function environment variable with the same name takes
precedence over Vault.

| Plugin                | Needs                                                                                                                                                 | Notes                                                                                                                                |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Site status           | Nothing                                                                                                                                               | Checks `https://www.myhealthcheckup.co.uk/` and the apex hourly                                                                      |
| Google Analytics 4    | `GOOGLE_SERVICE_ACCOUNT_JSON` (shared Google scope) and the GA4 property ID                                                                           | Add the service account as a Viewer in GA4. This codebase does not load a GA4 tag; GA4 only has data if the tag is added another way |
| Google Search Console | The Lovable connector keys (`LOVABLE_API_KEY`, `GOOGLE_SEARCH_CONSOLE_API_KEY`) already used by `gsc-resubmit-sitemap`, or the Google service account | Property defaults to `https://myhealthcheckup.co.uk/`                                                                                |
| AI briefing           | `LOVABLE_API_KEY`, which Lovable sets for the project. `ANTHROPIC_API_KEY` is optional and takes precedence                                           | Without a key of your own, briefings use the workspace's Lovable AI credits                                                          |

Conversions only match clicks when the provider's affiliate link carries our
click id. Set `subIdParam` per provider in
`src/lib/affiliate/affiliate-config.ts`. All are `null` today, so every
conversion shows as unattributed.

The **Conversion import** card is native: upload the network's transactions
report as CSV on `/control/affiliate` and the Revenue section picks it up.

## Adding a plugin

1. Add an entry to `supabase/functions/_shared/os/catalog.ts` (id, credentials,
   config fields, datasets, limitations, privacy note).
2. Add its payload types to `supabase/functions/_shared/os/contract.ts`.
3. Write `supabase/functions/os-plugins/adapters/<id>.ts` exporting
   `adapter: PluginAdapter`, with parsing in a pure `*-normalise.ts` module and
   vitest cases under `src/lib/os/__tests__/`.
4. Register it in `supabase/functions/os-plugins/adapters/index.ts`.
5. Read its snapshots in a section with `useSnapshot<T>(pluginId, dataset)`.

The Plugins page and the hourly sync pick it up from the catalogue.

## Security and privacy

- Every table and RPC is admin-with-MFA only (`has_role(auth.uid(), 'admin')`
  requires AAL2). Anonymous users cannot read or write any AI OS table.
- `os_get_plugin_secrets` (decrypted values) and
  `os_upsert_network_conversions` are executable by `service_role` only.
- Setting or removing a credential also writes an `audit_logs` row, without
  the value.
- The edge function accepts the service role key (cron) for `sync` only; every
  other action needs an admin user token with MFA. Error messages pass
  through `redact()`, which strips query strings, bearer tokens, Stripe keys
  and PEM blocks.
- No visitor IP address, user agent or account id is stored anywhere in this
  feature. To hold the click limits, a keyed hash of the address is counted in
  `affiliate_click_rate_limits`, apart from the clicks. It changes each day,
  and hashes over an hour old are deleted by the next counted click or by the
  `cleanup-rate-limits-hourly` job.
- Turning a plugin on or off, saving its settings, setting a credential and
  importing or changing conversions each write a row to `admin_activity_log`,
  which the Change log shows.
- Site status asks only for https addresses on `myhealthcheckup.co.uk` and
  does not follow a redirect to another site.
- The edge function names only the site's own origins in its CORS headers
  (`_shared/admin-cors.ts`), and refuses a suspended admin.

## Deploying

Merging to `main` applies the migrations and deploys the function. The steps
below are for a new project.

1. Apply `supabase/migrations/20261009160000_ai_os_dashboard.sql` (tables,
   RPCs, Vault functions, the `os-plugins-sync` and
   `os-plugin-sync-log-retention` cron jobs), then
   `20261011150000_os_conversions_keep_click_on_move.sql` (replaces
   `os_upsert_network_conversions` so a moved conversion keeps its click), then
   the five growth migrations of 31/12/2026, by name:
   `*_affiliate_click_limits.sql`, `*_os_plugin_sync_claims.sql`,
   `*_growth_changes_in_change_log.sql`, `*_affiliate_performance_rate.sql`
   and `*_affiliate_click_offsite_label.sql`.
2. Deploy the `os-plugins` edge function (`verify_jwt = false`; it checks the
   caller itself).
3. Open `/control/plugins`, run **Test connection** on each plugin you set up,
   then **Sync all now**.
4. Optional: add `ANTHROPIC_API_KEY` to bill AI briefings to your own Anthropic
   account in place of Lovable.

Until step 2, the hourly cron call returns 404 harmlessly and the Plugins page
says the edge function did not answer.

## Known issues found while building this (2026-10-09)

Three listed here are closed: the site was republished on 9 October 2026,
visitors lost direct insert rights on `affiliate_clicks` on 6 November 2026,
and overlapping manual syncs are refused since 31 December 2026.

- **`funnel_events` replay gap.** Production has accepted visitor funnel
  inserts since migration `20260930151340`, but that file was never committed,
  so a fresh replay dropped visitor events; visitor inserts also depended on
  RLS policy evaluation order. PR #64 restores the file, scopes `admin_funnel`
  to `authenticated` and gates `trackFunnelEvent` on analytics consent. The
  AI OS does not read this table.
- **No GA4 tag in the codebase, and nothing that feeds one.** Until 01/01/2027
  `src/lib/analytics.ts` pushed events to `window.dataLayer` and to `gtag`,
  Plausible and PostHog if a page had them, with no consent check. No page
  loads any of them, so the helper and its calls are gone.

## Tests

- SQL: `bash scripts/sql-tests/run-ai-os.sh` replays the affiliate and AI OS
  migrations twice on a disposable local Postgres with Supabase stand-ins, then
  runs `ai-os-growth.test.sql` (click limits, sync claims, Change log rows, the
  conversion rate) and `ai-os-dashboard.test.sql` (sweep and burst exclusion,
  London days and clock changes, the previous window, MFA gating, Vault
  write-only access, conversion upserts, clicks carried from moved copies,
  revenue totals, cron jobs).
- Edge function: `deno test supabase/functions/os-plugins`.
- Unit: `src/lib/os/__tests__/` and
  `src/lib/affiliate/__tests__/traffic-quality.test.ts` (vitest).
