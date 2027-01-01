-- Stand-ins for run-cc-operations.sh: the four tables split by year as live
-- has them on 31/12/2026 (partitions to 2028, a deny-all policy on each, the
-- same rights) engine_freezes and the
-- change log. pg_cron is in supabase-stubs.sql.
create table public.engine_freezes (
  id uuid primary key default gen_random_uuid(), path text not null unique,
  reason text not null, active boolean not null default true, unfreeze_reason text);
alter table public.engine_freezes enable row level security;
create table public.admin_activity_log (
  id uuid primary key default gen_random_uuid(), admin_user_id uuid, action text not null,
  resource_type text not null, resource_name text, new_value jsonb, success boolean,
  created_at timestamptz not null default clock_timestamp());

-- Every new table is given these, which are more than anon may keep.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;

do $$
declare
  t text;
  y integer;
  p text;
begin
  foreach t in array array['ai_operation_logs', 'funnel_events', 'platform_metrics', 'user_events'] loop
    p := case t when 'platform_metrics' then 'recorded_at' else 'created_at' end;
    execute format(
      'create table public.%1$I (id uuid not null default gen_random_uuid(), user_id uuid references auth.users(id) on delete set null, note text, %2$I timestamptz not null default now(), primary key (id, %2$I)) partition by range (%2$I)', t, p);
    execute format('create index on public.%I (user_id)', t);
    execute format('alter table public.%I enable row level security', t);
    for y in 2025 .. 2028 loop
      execute format('create table public.%I partition of public.%I for values from (%L) to (%L)',
        t || '_' || y, t, y || '-01-01 00:00:00+00', (y + 1) || '-01-01 00:00:00+00');
      execute format('alter table public.%I enable row level security', t || '_' || y);
      execute format('revoke all on public.%I from anon', t || '_' || y);
      execute format('grant select, references, trigger on public.%I to anon', t || '_' || y);
      execute format('create policy "__deny_all_api" on public.%I for all to anon, authenticated using (false) with check (false)', t || '_' || y);
    end loop;
  end loop;
end $$;
