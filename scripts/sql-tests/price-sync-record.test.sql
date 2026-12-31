\set ON_ERROR_STOP 1
-- The change log row a manual price sync leaves. Run by run-price-sync.sh
-- after price-sync.test.sql, on the same throwaway database.
create function pg_temp.check(cond boolean, what text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FAIL: %', what; end if;
  raise notice 'ok: %', what;
end $$;

select set_config('test.uid', '00000000-0000-4000-8000-000000000001', false);
select set_config('test.admin', 'on', false);
select set_config('request.jwt.claims', '{"aal":"aal2"}', false);
truncate public.mhc_manual_runs, public.scrape_runs, public.admin_activity_log;

select public.admin_request_price_sync('randox') as r \gset
select pg_temp.check((select count(*) = 1 and bool_and(admin_user_id = '00000000-0000-4000-8000-000000000001'
    and action = 'price_sync_requested' and resource_type = 'price_sync' and resource_id = 'randox'
    and resource_name = 'Randox Health' and success and error_message is null and new_value = :'r'::jsonb)
  from public.admin_activity_log), 'a queued sync is recorded once, with who asked, the provider and what was queued');

truncate public.admin_activity_log;
select public.admin_request_price_sync('randox');
select pg_temp.check((select count(*) = 1 and bool_and(not success
    and error_message like 'Nothing was queued. A manual sync was requested at %. Try again after %.')
  from public.admin_activity_log), 'a request that queued nothing is not recorded as one that worked');

truncate public.admin_activity_log;
select public.admin_request_price_sync(null);
select pg_temp.check((select count(*) = 1 and bool_and(success and resource_name = 'Every provider' and resource_id is null
    and new_value -> 'skipped' -> 0 ->> 'provider_id' = 'randox')
  from public.admin_activity_log), 'a sync of every provider is one row that names those left out');
truncate public.admin_activity_log;
select public.admin_request_price_sync(null);
select pg_temp.check((select count(*) = 1 and bool_and(not success and error_message = 'Nothing was queued.')
  from public.admin_activity_log), 'a second press on every provider queued nothing, and says so');

truncate public.admin_activity_log;
do $$ begin
  perform public.admin_request_price_sync('nobody');
exception when invalid_parameter_value then null; end $$;
select pg_temp.check((select count(*) = 0 from public.admin_activity_log), 'a refused request leaves no row');

-- The row and the request stand or fall together.
truncate public.mhc_manual_runs;
alter table public.admin_activity_log add constraint no_logging check (action <> 'price_sync_requested');
do $$ begin
  perform public.admin_request_price_sync('randox');
exception when check_violation then null; end $$;
select pg_temp.check((select count(*) = 0 from public.mhc_manual_runs), 'a sync that cannot be recorded is not queued');
alter table public.admin_activity_log drop constraint no_logging;
select pg_temp.check(not has_function_privilege('authenticated', 'private.record_price_sync_request(text,jsonb)', 'execute'), 'a browser cannot write the row itself');
