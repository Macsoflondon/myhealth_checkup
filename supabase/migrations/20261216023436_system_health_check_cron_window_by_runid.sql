-- Restored verbatim from supabase_migrations.schema_migrations (version 20261216023436, name system_health_check_cron_window_by_runid).
-- md5 of the recorded statements: f06b2a192df5393783b31ea4d4c7ab8f
-- Production already records this version as applied, so the migration runner never
-- re-runs it there. It runs only when a database is built from scratch (preview
-- branches, local development). See docs/MIGRATION_RECONCILIATION.md.

-- The cron check read every row of cron.job_run_details on each run. pg_cron opens a
-- new connection for every run, and a new connection pays 3 to 4 seconds for that
-- first full read. runid rises with start time, so find where the 26-hour window
-- starts on the primary key and read only those rows. Same results, verified.
do $$
declare
  v_def text := pg_get_functiondef('public.system_health_check()'::regprocedure);
  v_old text[] := array[
    $a$  v_more jsonb;
$a$,
    $b$  -- 4. Cron: the latest run of every active job that ran in the last 26 hours.
$b$,
    $c$    where x.start_time > v_now - interval '26 hours'
    order by x.jobid, x.start_time desc$c$
  ];
  v_new text[] := array[
    $a$  v_more jsonb;
  v_cron_from bigint;
$a$,
    $b$  -- 4. Cron: the latest run of every active job that ran in the last 26 hours.
  -- runid rises with start time, so find where the window starts on the
  -- primary key and read only those rows, not the whole table.
  select coalesce((select y.runid from cron.job_run_details y
                   where y.start_time <= v_now - interval '26 hours'
                   order by y.runid desc limit 1), 0)
    into v_cron_from;
$b$,
    $c$    where x.runid > v_cron_from
      and x.start_time > v_now - interval '26 hours'
    order by x.jobid, x.start_time desc$c$
  ];
  i int;
begin
  for i in 1 .. array_length(v_old, 1) loop
    if (length(v_def) - length(replace(v_def, v_old[i], ''))) / length(v_old[i]) <> 1 then
      raise exception 'system_health_check fragment % not found exactly once; function changed since inspection', i;
    end if;
    v_def := replace(v_def, v_old[i], v_new[i]);
  end loop;
  execute v_def;
end $$;
