-- Runs every scheduled job as pg_cron would, counts the requests each one queues, and
-- rolls it back. Fails if the jobs that queue any differ from :allowed.
-- Run through run-preview-replay.sh only.
\set ON_ERROR_STOP 1
select set_config('t.allowed', :'allowed', false) \g /dev/null
do $$
declare
  r record; v_before bigint; v_after bigint; v_out text := ''; v_detail text;
begin
  for r in select jobname, command from cron.job where active order by jobname loop
    begin
      select count(*) into v_before from net.http_request_queue;
      execute r.command;
      select count(*) into v_after from net.http_request_queue;
      raise exception 'rollback' using errcode = 'P0999', detail = (v_after - v_before)::text;
    exception
      when sqlstate 'P0999' then
        get stacked diagnostics v_detail = pg_exception_detail;
        if v_detail <> '0' then v_out := v_out || r.jobname || '=' || v_detail || ' '; end if;
      when others then null; -- the job failed, so its requests rolled back
    end;
  end loop;
  if btrim(v_out) <> current_setting('t.allowed') then
    raise exception 'FAIL: jobs that call out: "%", expected "%"', btrim(v_out), current_setting('t.allowed');
  end if;
end $$;
