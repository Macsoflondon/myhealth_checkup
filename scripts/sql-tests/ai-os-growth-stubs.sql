-- Three tables the later growth migrations need, as they stood on 30/12/2026
-- (columns and keys only). Used by run-ai-os.sh.
create table public.affiliate_click_rate_limits (
  ip_hash text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (ip_hash, window_start)
);
alter table public.affiliate_click_rate_limits enable row level security;
grant all on public.affiliate_click_rate_limits to service_role;

create table public.api_rate_limits (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null,
  client_key text not null,
  request_count integer not null default 1,
  window_start timestamptz not null,
  created_at timestamptz default now()
);
grant all on public.api_rate_limits to service_role;

create table public.admin_activity_log (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid references auth.users (id) on delete set null,
  action text not null,
  resource_type text not null,
  resource_id text,
  resource_name text,
  old_value jsonb,
  new_value jsonb,
  success boolean default true,
  created_at timestamptz not null default now()
);
