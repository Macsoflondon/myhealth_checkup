-- The tables the edge-public migrations touch, with production's columns.
create table public.api_rate_limits (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null,
  client_key text not null,
  request_count integer not null default 1,
  window_start timestamptz not null,
  created_at timestamptz default now()
);

-- live_comparison_panels with live's policy, privileges and number of rows on
-- 31/12/2026, and its job beside another one.
create table public.live_comparison_panels (id uuid primary key default gen_random_uuid(), slug text not null unique, rows jsonb not null);
insert into public.live_comparison_panels (slug, rows) select 'panel-' || n, jsonb_build_array(n) from generate_series(1, 26) n;
alter table public.live_comparison_panels enable row level security;
create policy "Public can view live comparison panels" on public.live_comparison_panels for select using (true);
grant select, references, trigger on public.live_comparison_panels to anon;
grant all on public.live_comparison_panels to authenticated, service_role;
create table public.panels_before as select * from public.live_comparison_panels;
select cron.schedule('refresh-live-comparison-panels-6h', '0 */6 * * *', 'select 1');
select cron.schedule('another-job', '0 * * * *', 'select 1');
