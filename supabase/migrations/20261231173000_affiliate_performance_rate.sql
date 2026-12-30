-- Affiliate imports: a conversion rate that cannot pass 100 per cent, and no
-- answer for a range that makes no sense.
--
-- Before: the rate divided every conversion in the range that matched any
-- click by the qualified clicks in the range. A conversion from an older click
-- or from an excluded click was in the first number and not in the second, and
-- two conversions from one click counted twice. A From date after the To date
-- answered zeros.
--
-- Now the rate counts qualified clicks in the range that led to at least one
-- conversion of the same provider in the range. A reversed or longer than 400
-- day range is refused, as in the two os_ summaries.
--
-- Live data on 30/12/2026: 0 conversions, so no figure changes. No row changes.
--
-- Undo: put back the function from 20261214032325_crux_control_fixes_20261214.sql.

create or replace function public.affiliate_performance(p_from timestamp with time zone, p_to timestamp with time zone, p_provider text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
declare v_result jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to <= p_from
     or p_to - p_from > interval '400 days' then
    raise exception 'Invalid date range' using errcode = '22023';
  end if;
  -- The rate is the share of the qualified clicks in the range that led to a
  -- conversion in the range. It counts clicks, not conversions, on both sides,
  -- so it cannot pass 100 per cent.
  with base as (
    select c.click_id, c.provider_id, c.placement, c.source_page, c.clicked_at, c.traffic_flag,
      count(*) over (
        partition by c.source_page
        order by c.clicked_at
        range between current row and interval '120 seconds' following
      ) as fwd
    from public.affiliate_clicks c
    where c.clicked_at >= p_from - interval '120 seconds' and c.clicked_at < p_to + interval '120 seconds'
  ), swept as (
    select b.*,
      coalesce(bool_or(b.fwd >= 10) over (
        partition by b.source_page
        order by b.clicked_at
        range between interval '120 seconds' preceding and current row
      ), false) as in_sweep
    from base b
  ), qualified as (
    select click_id, provider_id, placement from swept
    where clicked_at >= p_from and clicked_at < p_to
      and traffic_flag is null and not in_sweep
  ), clicks as (
    select provider_id, placement,
      count(*) filter (where traffic_flag is null and not in_sweep)::bigint as clicks,
      count(*)::bigint as recorded
    from swept
    where clicked_at >= p_from and clicked_at < p_to and (p_provider is null or provider_id = p_provider)
    group by provider_id, placement
  ), conv as (
    select v.provider_id, coalesce(c.placement, 'unattributed') as placement,
      count(*) filter (where v.status <> 'reversed')::bigint as conversions,
      count(*) filter (where v.status = 'confirmed')::bigint as confirmed,
      count(*) filter (where v.status = 'reversed')::bigint as reversed,
      coalesce(sum(v.commission_gbp) filter (where v.status <> 'reversed'), 0) as commission_gbp,
      coalesce(sum(v.order_value_gbp) filter (where v.status <> 'reversed'), 0) as order_value_gbp,
      count(distinct q.click_id) filter (where v.status <> 'reversed')::bigint as attributed
    from public.affiliate_conversions v
    left join public.affiliate_clicks c on c.click_id = v.click_id
    left join qualified q on q.click_id = v.click_id and q.provider_id = v.provider_id
    where v.converted_at >= p_from and v.converted_at < p_to and (p_provider is null or v.provider_id = p_provider)
    group by v.provider_id, coalesce(c.placement, 'unattributed')
  ), merged as (
    select coalesce(k.provider_id, v.provider_id) as provider_id, coalesce(k.placement, v.placement) as placement,
      coalesce(k.clicks, 0) as clicks, coalesce(k.recorded, 0) as recorded, coalesce(v.conversions, 0) as conversions,
      coalesce(v.attributed, 0) as attributed,
      coalesce(v.confirmed, 0) as confirmed,
      coalesce(v.reversed, 0) as reversed, coalesce(v.commission_gbp, 0) as commission_gbp, coalesce(v.order_value_gbp, 0) as order_value_gbp
    from clicks k full join conv v on v.provider_id = k.provider_id and v.placement = k.placement
  )
  select jsonb_build_object(
    'from', p_from, 'to', p_to, 'provider', p_provider,
    'clicks_rule', 'qualified clicks only: automated traffic and 120-second page sweeps are left out',
    'totals', (select jsonb_build_object('clicks', coalesce(sum(clicks),0),
        'recorded_clicks', coalesce(sum(recorded),0),
        'automated_clicks', coalesce(sum(recorded),0) - coalesce(sum(clicks),0),
        'conversions', coalesce(sum(conversions),0),
        'conversion_rate', case when sum(clicks) > 0 then round(sum(attributed)::numeric / sum(clicks), 4) end,
        'commission_gbp', round(coalesce(sum(commission_gbp),0),2), 'order_value_gbp', round(coalesce(sum(order_value_gbp),0),2)) from merged),
    'by_provider', coalesce((select jsonb_agg(jsonb_build_object('provider_id', provider_id, 'clicks', clicks, 'conversions', conversions,
        'conversion_rate', case when clicks > 0 then round(attributed::numeric / clicks, 4) end,
        'commission_gbp', round(commission_gbp,2)) order by clicks desc, provider_id)
      from (select provider_id, sum(clicks) clicks, sum(conversions) conversions, sum(attributed) attributed, sum(commission_gbp) commission_gbp from merged group by provider_id) p), '[]'::jsonb),
    'by_placement', coalesce((select jsonb_agg(jsonb_build_object('placement', placement, 'clicks', clicks, 'conversions', conversions,
        'conversion_rate', case when clicks > 0 then round(attributed::numeric / clicks, 4) end,
        'commission_gbp', round(commission_gbp,2)) order by clicks desc, placement)
      from (select placement, sum(clicks) clicks, sum(conversions) conversions, sum(attributed) attributed, sum(commission_gbp) commission_gbp from merged group by placement) p), '[]'::jsonb),
    'by_provider_placement', coalesce((select jsonb_agg(jsonb_build_object('provider_id', provider_id, 'placement', placement, 'clicks', clicks,
        'conversions', conversions, 'confirmed', confirmed, 'reversed', reversed,
        'conversion_rate', case when clicks > 0 then round(attributed::numeric / clicks, 4) end,
        'commission_gbp', round(commission_gbp,2)) order by provider_id, placement) from merged), '[]'::jsonb)
  ) into v_result;
  return v_result;
end; $function$
;
