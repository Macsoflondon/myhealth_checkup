-- Provider clicks: label fast clicking, and cap what one hour can record.
--
-- Before: /api/public/affiliate-click dropped every click past 20 in ten
-- minutes from one address, so those clicks were in no total, and nothing
-- limited all addresses together. On 29/11/2026 one crawl recorded 366 clicks
-- in 13 minutes and on 08/12/2026 another recorded 40 in 65 seconds. The
-- per-address counter was live for both, and it cannot pass 20 for one key in
-- one window, so both runs came from many addresses.
--
-- Now one call decides what happens to a click:
--   ok           record it
--   burst        record it with traffic_flag = 'burst' (over p_label_over)
--   address_cap  do not record it (over p_address_cap in ten minutes)
--   hourly_cap   do not record it (over p_hourly_cap from all addresses)
-- Clicks refused by a cap are counted in affiliate_click_cap_hits, and
-- os_clicks_summary returns them as not_recorded, so the Clicks screen can say
-- when a cap was reached. The numbers live in src/lib/affiliate/click-redirect.ts.
--
-- Live data on 30/12/2026: 627 rows in affiliate_clicks, none labelled burst,
-- 1 row in affiliate_click_rate_limits. This migration changes no row. The
-- traffic_flag check already allows 'burst'.
--
-- affiliate_click_rate_hit stays: the quiz funnel endpoint counts with it.
--
-- Undo: drop function public.affiliate_click_admit(text, integer, integer, integer);
-- put back os_clicks_summary from 20261009160000_ai_os_dashboard.sql;
-- drop table public.affiliate_click_cap_hits. Redeploy the earlier endpoint first.

create table if not exists public.affiliate_click_cap_hits (
  cap text not null check (cap in ('address', 'hourly')),
  window_start timestamptz not null,
  clicks integer not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (cap, window_start)
);

comment on table public.affiliate_click_cap_hits is
  'Provider clicks sent on without being recorded, per cap and window. No address, page or provider. Rows older than 24 months are deleted when a new one is written, the same age as affiliate_clicks.';

alter table public.affiliate_click_cap_hits enable row level security;
revoke all on public.affiliate_click_cap_hits from public, anon, authenticated;
grant select on public.affiliate_click_cap_hits to authenticated;
grant all on public.affiliate_click_cap_hits to service_role;

drop policy if exists "Admins read click cap hits" on public.affiliate_click_cap_hits;
create policy "Admins read click cap hits"
  on public.affiliate_click_cap_hits for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')));

drop policy if exists affiliate_click_cap_hits_read_requires_mfa on public.affiliate_click_cap_hits;
create policy affiliate_click_cap_hits_read_requires_mfa
  on public.affiliate_click_cap_hits as restrictive for select to authenticated
  using (((select auth.jwt()) ->> 'aal') = 'aal2');

create or replace function public.affiliate_click_admit(
  p_ip_hash text,
  p_label_over integer,
  p_address_cap integer,
  p_hourly_cap integer
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / 600) * 600);
  v_hits integer;
  v_cap text;
begin
  if p_ip_hash is null or length(p_ip_hash) <> 64
     or coalesce(p_label_over, 0) < 1
     or coalesce(p_address_cap, 0) < p_label_over
     or coalesce(p_hourly_cap, 0) < 1 then
    raise exception 'Invalid click limit arguments' using errcode = '22023';
  end if;

  insert into public.affiliate_click_rate_limits (ip_hash, window_start, hits)
  values (p_ip_hash, v_window, 1)
  on conflict (ip_hash, window_start)
    do update set hits = affiliate_click_rate_limits.hits + 1
  returning hits into v_hits;
  delete from public.affiliate_click_rate_limits
    where window_start < now() - interval '1 hour';

  -- The address cap comes first, so one address past it cannot use up the
  -- hour for everybody else.
  if v_hits > p_address_cap then
    v_cap := 'address';
  elsif not public.rate_limit_hit('affiliate-click', 'all', p_hourly_cap, 3600) then
    v_cap := 'hourly';
    v_window := to_timestamp(floor(extract(epoch from now()) / 3600) * 3600);
  end if;

  if v_cap is not null then
    insert into public.affiliate_click_cap_hits as h (cap, window_start)
    values (v_cap, v_window)
    on conflict (cap, window_start)
      do update set clicks = h.clicks + 1, last_at = greatest(h.last_at, now());
    delete from public.affiliate_click_cap_hits
      where last_at < now() - interval '24 months';
    return v_cap || '_cap';
  end if;

  return case when v_hits > p_label_over then 'burst' else 'ok' end;
end;
$$;

revoke all on function public.affiliate_click_admit(text, integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.affiliate_click_admit(text, integer, integer, integer)
  to service_role;

comment on function public.affiliate_click_admit(text, integer, integer, integer) is
  'Decides what the booking click endpoint does with one click: ok, burst, address_cap or hourly_cap. p_ip_hash is an HMAC of the address, never the address. service_role only.';

-- Same as the live definition of 30/12/2026, plus not_recorded.
create or replace function public.os_clicks_summary(p_from timestamp with time zone, p_to timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
declare
  v_prev_from timestamptz;
  v_prev_to timestamptz;
  v_result jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to <= p_from
     or p_to - p_from > interval '400 days' then
    raise exception 'Invalid date range' using errcode = '22023';
  end if;
  select w.prev_from, w.prev_to into v_prev_from, v_prev_to
  from public.os_previous_window(p_from, p_to) w;

  with base as (
    -- fwd: clicks on the same page in the 120 seconds from this one.
    select
      c.clicked_at, c.provider_id, c.test_id, c.source_page, c.placement, c.traffic_flag,
      count(*) over (
        partition by c.source_page
        order by c.clicked_at
        range between current row and interval '120 seconds' following
      ) as fwd
    from public.affiliate_clicks c
    where c.clicked_at >= v_prev_from - interval '120 seconds'
      and c.clicked_at < p_to + interval '120 seconds'
  ), swept as (
    -- A click is in a sweep when some 120-second span that starts at or
    -- before it, and reaches it, holds 10 or more clicks.
    select
      b.*,
      coalesce(bool_or(b.fwd >= 10) over (
        partition by b.source_page
        order by b.clicked_at
        range between interval '120 seconds' preceding and current row
      ), false) as in_sweep
    from base b
  ), classified as (
    select
      s.*,
      s.clicked_at >= p_from as is_current,
      coalesce(s.traffic_flag, case when s.in_sweep then 'sweep' end) as excluded_reason
    from swept s
    where (s.clicked_at >= p_from and s.clicked_at < p_to)
       or (s.clicked_at >= v_prev_from and s.clicked_at < v_prev_to)
  ), cur as (
    select * from classified where is_current
  ), qual as (
    select * from cur where excluded_reason is null
  ), totals as (
    select
      (select count(*) from cur) as raw,
      (select count(*) from qual) as qualified,
      (select count(*) from classified where not is_current) as prev_raw,
      (select count(*) from classified where not is_current and excluded_reason is null) as prev_qualified
  ), days as (
    select d::date as day
    from generate_series(
      (p_from at time zone 'Europe/London')::date,
      ((p_to - interval '1 microsecond') at time zone 'Europe/London')::date,
      interval '1 day'
    ) d
  ), daily as (
    select
      d.day,
      count(c.clicked_at) filter (where c.excluded_reason is null) as qualified,
      count(c.clicked_at) filter (where c.excluded_reason is not null) as excluded
    from days d
    left join cur c on (c.clicked_at at time zone 'Europe/London')::date = d.day
    group by d.day
  ), burst_rows as (
    select
      c.source_page, c.clicked_at, c.provider_id,
      coalesce(
        c.clicked_at - lag(c.clicked_at) over (partition by c.source_page order by c.clicked_at)
          > interval '120 seconds',
        true
      ) as starts_group
    from cur c
    where c.excluded_reason = 'sweep'
  ), burst_groups as (
    select
      r.*,
      sum(case when r.starts_group then 1 else 0 end)
        over (partition by r.source_page order by r.clicked_at) as grp
    from burst_rows r
  ), bursts as (
    select
      g.source_page,
      min(g.clicked_at) as started_at,
      max(g.clicked_at) as ended_at,
      count(*) as clicks,
      array_agg(distinct g.provider_id order by g.provider_id) as providers
    from burst_groups g
    group by g.source_page, g.grp
  ), top_tests as (
    select q.provider_id, q.test_id, count(*) as clicks
    from qual q
    where q.test_id is not null
    group by q.provider_id, q.test_id
    order by count(*) desc, q.test_id
    limit 10
  )
  select jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'generated_at', now(),
    'method', jsonb_build_object(
      'burst_window_seconds', 120,
      'burst_min_clicks', 10,
      'timezone', 'Europe/London'
    ),
    'totals', (
      select jsonb_build_object(
        'raw', t.raw,
        'qualified', t.qualified,
        'excluded', t.raw - t.qualified,
        'excluded_by_reason', coalesce((
          select jsonb_object_agg(x.excluded_reason, x.n)
          from (
            select excluded_reason, count(*) as n
            from cur where excluded_reason is not null
            group by excluded_reason
          ) x
        ), '{}'::jsonb)
      )
      from totals t
    ),
    'previous', (
      select jsonb_build_object(
        'raw', t.prev_raw,
        'qualified', t.prev_qualified,
        'from', v_prev_from,
        'to', v_prev_to
      )
      from totals t
    ),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day', to_char(d.day, 'YYYY-MM-DD'),
        'qualified', d.qualified,
        'excluded', d.excluded
      ) order by d.day)
      from daily d
    ), '[]'::jsonb),
    'by_provider', coalesce((
      select jsonb_agg(jsonb_build_object(
        'provider_id', p.provider_id,
        'clicks', p.clicks,
        'share', round(p.clicks::numeric / nullif(t.qualified, 0), 4)
      ) order by p.clicks desc, p.provider_id)
      from (select provider_id, count(*) as clicks from qual group by provider_id) p
      cross join totals t
    ), '[]'::jsonb),
    'by_placement', coalesce((
      select jsonb_agg(jsonb_build_object(
        'placement', p.placement,
        'clicks', p.clicks,
        'share', round(p.clicks::numeric / nullif(t.qualified, 0), 4)
      ) order by p.clicks desc, p.placement)
      from (select placement, count(*) as clicks from qual group by placement) p
      cross join totals t
    ), '[]'::jsonb),
    'top_pages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'source_page', p.source_page,
        'clicks', p.clicks
      ) order by p.clicks desc, p.source_page)
      from (
        select source_page, count(*) as clicks
        from qual
        group by source_page
        order by count(*) desc, source_page
        limit 10
      ) p
    ), '[]'::jsonb),
    'top_tests', coalesce((
      select jsonb_agg(jsonb_build_object(
        'provider_id', tt.provider_id,
        'test_id', tt.test_id,
        'test_name', pt.test_name,
        'clicks', tt.clicks
      ) order by tt.clicks desc, tt.test_id)
      from top_tests tt
      left join public.provider_tests pt
        on pt.id = case
          when tt.test_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          then tt.test_id::uuid
        end
    ), '[]'::jsonb),
    'excluded_bursts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'source_page', b.source_page,
        'started_at', b.started_at,
        'ended_at', b.ended_at,
        'clicks', b.clicks,
        'providers', to_jsonb(b.providers)
      ) order by b.clicks desc, b.started_at)
      from (select * from bursts order by clicks desc, started_at limit 5) b
    ), '[]'::jsonb),
    -- Clicks the endpoint sent on and did not record, because a cap was
    -- reached. They are in none of the totals above.
    'not_recorded', (
      select jsonb_build_object(
        'clicks', coalesce(sum(h.clicks), 0),
        'times', coalesce((
          select jsonb_agg(jsonb_build_object(
            'cap', t.cap,
            'started_at', t.first_at,
            'ended_at', t.last_at,
            'clicks', t.clicks
          ) order by t.last_at desc, t.cap)
          from (
            select * from public.affiliate_click_cap_hits
            where last_at >= p_from and first_at < p_to
            order by last_at desc, cap
            limit 5
          ) t
        ), '[]'::jsonb),
        'times_total', count(*)
      )
      from public.affiliate_click_cap_hits h
      where h.last_at >= p_from and h.first_at < p_to
    ),
    'last_click_at', (select max(clicked_at) from public.affiliate_clicks),
    'last_qualified_click_at', (select max(clicked_at) from qual),
    -- The first recorded click. A previous window that starts before it
    -- is only partly covered, so the dashboard shows no comparison.
    'tracking_since', (select min(clicked_at) from public.affiliate_clicks)
  ) into v_result;

  return v_result;
end;
$function$
;
