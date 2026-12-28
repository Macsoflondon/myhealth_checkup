-- Restored from supabase_migrations.schema_migrations (version 20261214043659, name remove_lola_from_shopify_prefetch_20261214).
-- md5 of the recorded statements: 03f44e07f08eae87433e7d365d4a545b
-- Production already records this version as applied, so the migration runner never
-- re-runs it there. It runs only when a database is built from scratch (preview
-- branches, local development). See docs/MIGRATION_RECONCILIATION.md.
--
-- Replay adaptation (2026-12-28): mhc_prefetch_shopify_feeds() now checks for the Vault
-- secret mhc_sync_secret first and raises without it, so a preview copy no longer fetches
-- the providers' feeds four times a day. Both files that define the function carry the
-- check, so a replay that stops between or after them is covered. Production ran the
-- original and gets the check from a separate migration. The rest runs unchanged.

-- Lola Health left Shopify around 10 Dec 2026 and now syncs from its sitemap and product pages.
-- Remove its feed from the Shopify prefetch list. Everything else is unchanged.
CREATE OR REPLACE FUNCTION public.mhc_prefetch_shopify_feeds()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_url text;
  v_id bigint;
  v_count integer := 0;
begin
  -- Live only: raises when Vault has no mhc_sync_secret, as on a preview copy.
  perform public.mhc_sync_secret();

  foreach v_url in array array[
    'https://www.clinilabs.co.uk/products.json?limit=250&page=1',
    'https://www.medichecks.com/products.json?limit=250&page=1',
    'https://www.medichecks.com/products.json?limit=250&page=2',
    'https://www.medichecks.com/products.json?limit=250&page=3',
    'https://goodbodyclinic.com/products.json?limit=250&page=1',
    'https://goodbodyclinic.com/products.json?limit=250&page=2',
    'https://londonhealthcompany.co.uk/products.json?limit=250&page=1',
    'https://londonhealthcompany.co.uk/products.json?limit=250&page=2'
  ]
  loop
    v_id := net.http_get(
      url := v_url,
      headers := jsonb_build_object(
        'User-Agent', 'myhealthcheckup-comparison-bot/1.0 (+https://myhealthcheckup.co.uk)',
        'Accept', 'application/json'
      ),
      timeout_milliseconds := 60000
    );
    insert into public.mhc_feed_requests (feed_url, request_id, requested_at)
    values (v_url, v_id, now())
    on conflict (feed_url) do update
      set request_id = excluded.request_id, requested_at = excluded.requested_at;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$function$;

-- The stored copy of Lola's empty feed is no longer read.
delete from public.mhc_feed_requests
 where feed_url = 'https://lolahealth.com/products.json?limit=250&page=1';
