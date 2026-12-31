-- The delisting job hides a test only on complete evidence (edge-sync-5).
--
-- What changes: public.reconcile_delisted_provider_tests(), the gate before a
-- provider's stale tests are hidden. Nothing else in the function changes.
--   1. Only a "success" row that a live price sync wrote (scraper_function
--      "mhc-...") proves that a sync ran. Until now any "success" row did, so a
--      run of an old price function or an Apify import opened the gate. The
--      picture sync (mhc-image-sync) reads no price and proves nothing. A trial
--      run (metadata dry_run) stores nothing and proves nothing.
--   2. A provider with a run in the last 7 hours that did not succeed hides
--      nothing: "partial", "error", still running, or a status the function does
--      not know. Several jobs read one provider in turn (five for Medical
--      Diagnosis, three for Medichecks), and one good batch used to vouch for a
--      batch that failed for our own reasons.
-- Decided by the platform lead on 31/12/2026: never hide a test on incomplete
-- evidence. The syncs run every six hours, so a test waits one more cycle.
--
-- On live data: the definition read on 31/12/2026 is the one replaced here. The
-- file changes no row. In the day before, one run of 60 did not succeed (Medical
-- Diagnosis, 30/12/2026 12:22 UTC) and no listed test was 72 hours stale.
--
-- Undo: run the function text of 20261028050709 again.
create or replace function public.reconcile_delisted_provider_tests()
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  r record;
  v_result jsonb := '[]'::jsonb;
  v_hidden int;
begin
  for r in
    select pt.provider_id,
           count(*) as active_rows,
           count(*) filter (where coalesce(pt.last_validated_at, pt.scraped_at) > now() - interval '24 hours') as fresh_rows
    from provider_tests pt
    where pt.is_active
    group by pt.provider_id
  loop
    if not exists (
      select 1 from scrape_runs sr
      where sr.provider_id = r.provider_id
        and sr.scraper_function like 'mhc-%'
        and sr.scraper_function <> 'mhc-image-sync'
        and sr.metadata ->> 'dry_run' is distinct from 'true'
        and sr.status = 'success'
        and sr.started_at > now() - interval '12 hours'
    ) then
      v_result := v_result || jsonb_build_object('provider', r.provider_id, 'skipped', 'no_recent_successful_run');
      continue;
    end if;

    if exists (
      select 1 from scrape_runs sr
      where sr.provider_id = r.provider_id
        and sr.scraper_function like 'mhc-%'
        and sr.scraper_function <> 'mhc-image-sync'
        and sr.metadata ->> 'dry_run' is distinct from 'true'
        and sr.status is distinct from 'success'
        and sr.started_at > now() - interval '7 hours'
    ) then
      v_result := v_result || jsonb_build_object('provider', r.provider_id, 'skipped', 'last_cycle_incomplete');
      continue;
    end if;

    if r.fresh_rows::numeric / greatest(r.active_rows, 1) < 0.8 then
      v_result := v_result || jsonb_build_object('provider', r.provider_id, 'skipped', 'coverage_below_80_percent',
        'fresh', r.fresh_rows, 'active', r.active_rows);
      continue;
    end if;

    with stale as (
      select id, test_name, price, url
      from provider_tests
      where provider_id = r.provider_id
        and is_active
        and coalesce(last_validated_at, scraped_at) < now() - interval '72 hours'
      order by coalesce(last_validated_at, scraped_at)
      limit greatest(floor(r.active_rows * 0.2)::int, 1)
    ), upd as (
      update provider_tests pt
      set is_active = false, data_status = 'stale', updated_at = now()
      from stale
      where pt.id = stale.id
      returning pt.id, stale.test_name, stale.price, stale.url
    ), logged as (
      insert into product_change_log (provider_test_id, provider_id, change_type, old_value, new_value, changed_by)
      select upd.id::text, r.provider_id, 'delisted_auto',
             jsonb_build_object('is_active', true, 'test_name', upd.test_name, 'price', upd.price, 'url', upd.url),
             jsonb_build_object('is_active', false, 'reason', 'not found on provider site for 72 hours'),
             'reconcile_delisted_provider_tests'
      from upd
      returning 1
    )
    select count(*) into v_hidden from logged;

    v_result := v_result || jsonb_build_object('provider', r.provider_id, 'hidden', v_hidden);
  end loop;
  return jsonb_build_object('ran_at', now(), 'providers', v_result);
end;
$function$;

revoke all on function public.reconcile_delisted_provider_tests() from public, anon, authenticated;
grant execute on function public.reconcile_delisted_provider_tests() to service_role;
