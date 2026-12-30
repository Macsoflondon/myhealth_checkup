# Idle home page speed, 20/12/2026

Not published. No database change was made. The SQL at the end is optional and not applied.

## Where the time goes

Measured from a London-side client against `https://myhealthcheckup.co.uk` on 20/12/2026 (04:22 to 04:58 UTC). `PUT /` is answered by the server before any page is rendered, so it shows the cost of starting the server and loading the app without rendering or reading the catalogue.

| State           | `PUT /` (start and app load, no render) | First `GET /` | Next `GET /`   |
| --------------- | --------------------------------------- | ------------- | -------------- |
| Warm            | 0.04 s                                  | 0.39 s        | 0.67 to 0.77 s |
| Idle 5 minutes  | 0.45 s                                  | 1.84 s        | 1.00 to 1.05 s |
| Idle 10 minutes | 0.89 s                                  | 1.31 s        | 0.67 to 1.43 s |
| Idle 20 minutes | 0.29 s                                  | 1.24 s        | 0.70 to 1.15 s |

- Database reads are not slow: each home page catalogue read answered in 0.05 to 0.08 s from here, including a new TLS connection (0.02 to 0.03 s). The home page makes about 12 reads in three rounds.
- Starting an idle server and loading the app costs 0.3 to 0.9 s before any rendering.
- Rendering the home page with empty in-memory caches costs a further 1.2 to 1.8 s near the database.
- An idle visit near London is therefore about 1.5 to 2.7 s in total, against 0.2 to 0.8 s warm.

Real visitors, 16 to 20 Dec (31 home page readings): median 3.0 s, 75th percentile 3.55 s, one 17.5 s outlier. Only 5 of 31 were from the UK (0.97 to 2.2 s). The rest were single visits from the US, France, Germany, Vietnam, Hong Kong, Singapore, Japan, Australia, Argentina, Canada, Poland and Ireland, each arriving at a data centre that had never served the site, where every catalogue round trip also crosses the distance to the UK database.

The 17.5 s reading came 31 seconds after another visit from the same region. The catalogue cache kept a read that was still in progress and shared it between visitors, which the hosting runtime does not support: if the first visitor leaves, the second waits on a read that never finishes. Fixed (see below).

## What changed

1. `src/lib/server/public-html-cache.ts` (new) and `src/server.ts`: whole public pages are stored in the hosting edge cache and served to signed-out visitors without rendering. Fresh for 300 seconds; after that the stored page is still served at once, for up to six hours, while a new copy renders in the background. A publish starts a new set of stored pages (`vite.config.ts` build id).
2. `src/lib/security-headers.ts`: a stored page's policy lists the SHA-256 hash of each inline script that carried the rendering response's nonce instead of a nonce. No `unsafe-inline`, no `strict-dynamic`. The visitor whose request rendered the page still gets the nonce policy. `/admin`, `/control` and account pages now answer `private, no-store`; API routes and server functions get the same unless they set their own.
3. Never stored or served from the cache: a request with an `Authorization` header or a cookie whose name starts `sb-` or contains auth, session, token or jwt; `/admin`, `/control`, `/account`, `/portal`, `/dashboard`, `/health-dashboard`, `/profile`, `/auth`, `/reset-password`, `/notification-history`, `/api`, server functions; anything that is not a 200 HTML page; a page that sets a cookie; a page rendered while a catalogue read failed (`src/router.tsx`).
4. `src/services/public-catalogue-memo.ts`: keeps finished values only.
5. Every response carries `x-mhc-cache` (HIT, STALE, MISS, BYPASS) and `Server-Timing`.

Hosting itself does not cache HTML and serves prerendered files without the app's security headers (`/robots.txt` has none of them today), so build-time prerendering of the home page was rejected.

## Measuring after publishing

```
curl -s -o /dev/null -D - https://myhealthcheckup.co.uk/ | grep -iE 'x-mhc-cache|server-timing'
```

- `cache;desc="HIT age=12s"`: served from the stored page.
- `instance;desc="new request=1"`: the server instance had just started.
- `app-load;dur=`: time to load the app on a new instance. Absent on a cache hit.
- `server;dur=`: total time inside the server.
- `catalogue;dur=..;desc="database=N edge=N memory=N"`: catalogue reads and where they were answered.

The second request to `/` from the same place should say HIT. If it always says MISS, the hosting edge cache is not available to this project and the fallback below applies.

## Limits

- The cache is per data centre. A first visitor in a region that has had no visit in six hours still gets a full render.
- A stored page can be up to six hours old in the first response, matching the six-hourly catalogue sync. Prices on it are re-read by the browser after it loads; search engines see the stored copy. Change `HTML_STALE_SECONDS` to shorten this.
- A cache hit still pays for starting an idle server, without the app load.

## Optional keep-warm (not applied)

`system-health-check` already requests the site every ten minutes. This job requests the home page every four minutes so the London copy never goes stale. It only warms the data centre nearest the database.

```sql
select cron.schedule(
  'home-keep-warm',
  '*/4 * * * *',
  $$select net.http_get(
      url := 'https://myhealthcheckup.co.uk/',
      headers := '{"User-Agent":"mhc-keep-warm/1.0"}'::jsonb,
      timeout_milliseconds := 20000
  )$$
);
-- Undo: select cron.unschedule('home-keep-warm');
```

## Largest paint follow-up (22/12/2026)

Real visitors, 15 to 22 Dec, home page: LCP p75 7.7 s (41 readings), FCP p75 7.5 s, TTFB p75 3.7 s. The largest element is the hero still (40 KB AVIF, already preloaded at high priority).

- About half of the delay is the server response. Production still answers `private, no-cache` with no `x-mhc-cache` header: the page cache (fabafca53, 29d24e747) is not published (last publish 17/12/2026 01:30 UTC).
- The rest is download contention before the first paint. The page preloaded 11 extra pictures that sit below the first screen: nine provider logos inside test cards and two featured-kit photos marked high priority, two of them on other hosts.
- Change: card logos load lazily (`UniversalTestCard.tsx`) and the featured kits no longer claim high priority (`DreamHealthShowcase.tsx`). Image preloads on `/` fall from 12 to 1.
- Lab check against production, 1.6 Mbit/s, 300 ms latency, 4x CPU, three runs each: first byte to largest paint fell from 2.9 to 3.0 s to 2.3 to 2.4 s.
- Not changed: 36 script preloads (about 335 KB compressed) still share the connection with the stylesheet and hero.
- Traffic caveat: all 51 home visits were single-page desktop Chrome visits with no clicks, mostly from outside the UK, so much of the field figure is likely automated traffic on slow links.

## Script preload filter (22/12/2026)

`plugins/critical-script-preloads.ts`, registered in `vite.config.ts`, filters only TanStack Start's generated SSR manifest. The homepage's initial HTML now preloads the entry, React and the homepage route chunk: three script hints instead of 36. Other static imports still load through the browser's normal module graph, and lazy sections keep Vite's own preload maps. The entry, React and homepage route files were byte-identical to the baseline build; mutating Rollup's chunk metadata was rejected because it rewrote those executable maps.

Three fresh local production visits per build, 1280 x 1800, 1.6 Mbit/s download, 150 ms latency and 4x CPU throttling:

| Median                                 | Baseline | Filtered |                Change |
| -------------------------------------- | -------: | -------: | --------------------: |
| LCP                                    | 4,128 ms | 2,220 ms | 1,908 ms faster (46%) |
| DOM Content Loaded                     | 2,365 ms | 2,480 ms |         115 ms slower |
| Load                                   | 4,506 ms | 4,163 ms |         344 ms faster |
| Scripts finished by LCP                |       36 |        2 |              34 fewer |
| Encoded resource bytes finished by LCP |  520,319 |  153,463 |             70% fewer |

LCP ranges were 4,008 to 4,244 ms before and 2,136 to 2,228 ms after. The largest paint remained the 40 KB hero AVIF. Every run passed a keyboard pause/play hydration check with no page errors or CSP errors. `/tests/cancer` rendered and its sort control worked after the same manifest filter. `/wellness` returned the existing catalogue-unavailable 500 response on both baseline and filtered local builds, so its full catalogue rendering was not verified here. `/control` retained `private, no-store` and its security headers. Nothing was published; production LCP still needs the owner's after-publish measurement.
