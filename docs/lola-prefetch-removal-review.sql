-- REVIEW ONLY. Not applied. For the site owner or Claude to apply.
--
-- Lola Health left Shopify around 10/12/2026 and is now synced from its
-- sitemap and product pages (mhc-shopify-sync, ?provider=lola-health).
-- The store list for the mhc-shopify-prefetch cron job lives in this database
-- function, so removing Lola from it is a database change.
--
-- The only difference from the live definition (read on 14/12/2026) is the
-- removed line:
--     'https://lolahealth.com/products.json?limit=250&page=1',
-- The function then requests eight feed pages instead of nine.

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

-- Optional tidy-up of the stored copy of Lola's empty feed:
-- delete from public.mhc_feed_requests
--   where feed_url = 'https://lolahealth.com/products.json?limit=250&page=1';

-- Check after applying: select public.mhc_prefetch_shopify_feeds();  -- returns 8
