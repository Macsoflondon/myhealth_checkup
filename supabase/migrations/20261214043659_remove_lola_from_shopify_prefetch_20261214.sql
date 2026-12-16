-- Restored verbatim from supabase_migrations.schema_migrations (version 20261214043659, name remove_lola_from_shopify_prefetch_20261214).
-- md5 of the recorded statements: 03f44e07f08eae87433e7d365d4a545b
-- Production already records this version as applied, so the migration runner never
-- re-runs it there. It runs only when a database is built from scratch (preview
-- branches, local development). See docs/MIGRATION_RECONCILIATION.md.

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
