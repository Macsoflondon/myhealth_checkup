-- Plugin syncs: one at a time for each plugin, and the last run of each kind.
--
-- Before: the sync log got its row when a sync ended, up to a minute after it
-- began, so the one minute wait between manual syncs saw nothing and two syncs
-- of one plugin could overlap. For site status both runs then read the same
-- history and one run's check was lost.
--
-- Now os_begin_plugin_sync() claims the plugin and writes a "running" row
-- before the sync starts. The os-plugins function updates that row when the
-- sync ends. A row left "running" by a function that was stopped is closed as
-- an error by the next claim.
--
-- os_plugin_last_runs() returns the newest sync and the newest connection test
-- of each plugin. The Plugins page looked for them in the newest 50 log rows,
-- which cover about a day.
--
-- Live data on 30/12/2026: 3,944 log rows with status ok or error. No row is
-- changed. The health check reads ok and error rows only, so a running row
-- does not count as a result.
--
-- Undo: redeploy the earlier os-plugins function, drop both functions, delete
-- rows with status 'running' and put the status check back to
-- ('ok', 'error', 'skipped').

alter table public.os_plugin_sync_log
  drop constraint if exists os_plugin_sync_log_status_chk;
alter table public.os_plugin_sync_log
  add constraint os_plugin_sync_log_status_chk
  check (status in ('running', 'ok', 'error', 'skipped'));

create or replace function public.os_begin_plugin_sync(
  p_plugin text,
  p_trigger text,
  p_running_seconds integer,
  p_manual_wait_seconds integer
)
returns table (log_id bigint, refused text, wait_seconds integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now constant timestamptz := clock_timestamp();
  v_started timestamptz;
begin
  if p_plugin is null or p_plugin !~ '^[a-z0-9_]{2,40}$'
     or p_trigger is null or p_trigger not in ('cron', 'manual')
     or coalesce(p_running_seconds, 0) < 1
     or coalesce(p_manual_wait_seconds, -1) < 0 then
    raise exception 'Invalid sync arguments' using errcode = '22023';
  end if;

  -- Two claims for one plugin take turns, so the second sees the first's row.
  perform pg_advisory_xact_lock(hashtextextended('os_begin_plugin_sync|' || p_plugin, 0));

  update public.os_plugin_sync_log l
     set status = 'error', finished_at = v_now,
         message = 'The sync stopped before it finished.'
   where l.plugin_id = p_plugin and l.status = 'running'
     and l.started_at <= v_now - make_interval(secs => p_running_seconds);

  select max(l.started_at) into v_started
    from public.os_plugin_sync_log l
   where l.plugin_id = p_plugin and l.status = 'running';
  if v_started is not null then
    return query select null::bigint, 'running'::text,
      greatest(1, ceil(extract(epoch from
        v_started + make_interval(secs => p_running_seconds) - v_now))::integer);
    return;
  end if;

  if p_trigger = 'manual' then
    select max(l.started_at) into v_started
      from public.os_plugin_sync_log l
     where l.plugin_id = p_plugin and l.trigger = 'manual'
       and l.started_at > v_now - make_interval(secs => p_manual_wait_seconds);
    if v_started is not null then
      return query select null::bigint, 'too_soon'::text,
        greatest(1, ceil(extract(epoch from
          v_started + make_interval(secs => p_manual_wait_seconds) - v_now))::integer);
      return;
    end if;
  end if;

  return query
    insert into public.os_plugin_sync_log as l (plugin_id, trigger, status, started_at)
    values (p_plugin, p_trigger, 'running', v_now)
    returning l.id, null::text, 0;
end;
$$;

revoke all on function public.os_begin_plugin_sync(text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.os_begin_plugin_sync(text, text, integer, integer)
  to service_role;
comment on function public.os_begin_plugin_sync(text, text, integer, integer) is
  'Claims one plugin for a sync and returns the id of its "running" log row, or why it was refused (running, too_soon) and for how long. service_role only.';

-- Runs as the caller, so the log's own admin and two-step policies apply.
create or replace function public.os_plugin_last_runs()
returns setof public.os_plugin_sync_log
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select distinct on (l.plugin_id, l.trigger = 'test') l.*
    from public.os_plugin_sync_log l
   order by l.plugin_id, l.trigger = 'test', l.started_at desc, l.id desc;
$$;

revoke all on function public.os_plugin_last_runs() from public, anon;
grant execute on function public.os_plugin_last_runs() to authenticated, service_role;
comment on function public.os_plugin_last_runs() is
  'The newest sync and the newest connection test of each plugin, however old.';
