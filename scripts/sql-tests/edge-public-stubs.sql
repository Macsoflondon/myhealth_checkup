-- The tables the edge-public migrations touch, with production's columns.
create table public.api_rate_limits (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null,
  client_key text not null,
  request_count integer not null default 1,
  window_start timestamptz not null,
  created_at timestamptz default now()
);
