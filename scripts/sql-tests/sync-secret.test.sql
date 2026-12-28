-- Runs every scheduled command that uses the sync secret, as pg_cron would, then
-- compares what was sent. Run through run-sync-secret.sh only.
\set ON_ERROR_STOP 1
select set_config('t.label', :'label', false), set_config('t.sent', :'sent', false),
       set_config('t.failed', :'failed', false), set_config('t.header', :'header', false) \g /dev/null
truncate net.requests;
do $$
declare
  r record; v_failed int := 0; v_sent int; v_wrong int;
  v_header text := nullif(current_setting('t.header'), 'NULL');
begin
  for r in select command from cron.job where command like '%mhc_sync_secret%' order by jobname loop
    begin
      execute r.command;
    exception
      when not_null_violation then v_failed := v_failed + 1;
      when raise_exception then
        if sqlerrm <> 'Missing Vault secret: mhc_sync_secret' then raise; end if;
        v_failed := v_failed + 1;
    end;
  end loop;
  select count(*), count(*) filter (where headers ->> 'x-mhc-sync-secret' is distinct from v_header
                                       or url not like 'https://clvuioagsgfadynuvodj.supabase.co/%')
    into v_sent, v_wrong from net.requests;
  if v_sent <> current_setting('t.sent')::int or v_failed <> current_setting('t.failed')::int or v_wrong <> 0 then
    raise exception 'FAIL: % (sent %, failed %, wrong %)', current_setting('t.label'), v_sent, v_failed, v_wrong;
  end if;
  raise notice 'ok: %', current_setting('t.label');
end $$;
