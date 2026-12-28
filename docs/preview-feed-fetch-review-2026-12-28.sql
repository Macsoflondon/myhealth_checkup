-- APPROVED 28/12/2026 and committed as supabase/migrations/20261228101344_mhc_prefetch_shopify_feeds_requires_sync_secret.sql.
-- Kept as the reviewed text. Do not run it from here.
-- Evidence and apply order: docs/preview-replay-review-2026-12-28.md
-- Test: scripts/sql-tests/run-preview-replay.sh
--
-- mhc_prefetch_shopify_feeds() needs no secret, so the job mhc-shopify-prefetch also ran on
-- every preview copy: eight provider feed pages, four times a day. It now reads
-- mhc_sync_secret first. A copy has no such Vault entry, so the job raises before it
-- requests anything. On live the secret exists and the job is unchanged. If it ever went
-- missing there, the job fails with that error, which alert-failed-cron-runs reports,
-- instead of stopping silently. The secret is not used, returned or logged here.
-- create or replace keeps the owner and the grants (postgres and service_role).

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

-- Rollback: run the function definition in 20261214043659 as production recorded it,
-- which is this one without the check.
