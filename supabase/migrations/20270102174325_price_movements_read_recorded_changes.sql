-- mcp_price_movements() reads recorded price changes instead of price snapshots
-- (edge-sync-7).
--
-- WHY: the function compared the first and the last row of provider_test_history
-- in a window. That worked only for providers whose sync wrote a history row for
-- every test on every run (Medichecks and Clinilabs, 181,579 of 230,843 rows on
-- 31/12/2026). The syncs now write a history row only when a price or total
-- moves, so one change leaves one row and first equals last. For the other
-- providers it never worked. provider_price_changes holds the old and the new
-- price of every change, for every provider, written by a trigger.
--
-- WHAT: the same arguments, access rule and answer. "from_price" is the price
-- before the first change in the window, "to_price" the price after the last, and
-- first_seen_at / last_seen_at are the times of those two changes. A price that
-- ended where it began is still left out. The second list (price_history) is
-- unchanged.
--
-- On live data: no row changes. provider_price_changes held 31 changes, the last
-- one on 19/11/2026.
--
-- Undo: run the function text of 20261001090000 again.
create or replace function public.mcp_price_movements(
  p_days integer default 30,
  p_provider text default null::text,
  p_direction text default 'any'::text,
  p_min_change_percentage numeric default 0,
  p_limit integer default 50
)
returns jsonb
language plpgsql
stable
set search_path to 'public'
as $function$
declare
  v_since timestamptz := now() - make_interval(days => greatest(p_days, 1));
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_dir text := coalesce(p_direction, 'any');
  v_min numeric := coalesce(p_min_change_percentage, 0);
  v_result jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'permission denied' using errcode = '42501';
  end if;

  with h as (
    select c.provider_test_id, c.provider_id, c.test_name, c.old_price, c.new_price, c.changed_at,
           row_number() over (partition by c.provider_test_id order by c.changed_at, c.id) as rn_first,
           row_number() over (partition by c.provider_test_id order by c.changed_at desc, c.id desc) as rn_last
    from public.provider_price_changes c
    where c.changed_at >= v_since
      and (p_provider is null or c.provider_id = p_provider)
  ),
  m as (
    select l.provider_id, l.test_name, f.old_price as from_price, l.new_price as to_price,
           round(l.new_price - f.old_price, 2) as delta,
           case when f.old_price = 0 then null else round((l.new_price - f.old_price) / f.old_price * 100, 2) end as change_percentage,
           f.changed_at as first_seen_at, l.changed_at as last_seen_at
    from h f join h l on l.provider_test_id = f.provider_test_id and l.rn_last = 1
    where f.rn_first = 1 and l.new_price <> f.old_price
  ),
  mf as (
    select * from m
    where (v_dir = 'any' or (v_dir = 'up' and delta > 0) or (v_dir = 'down' and delta < 0))
      and (v_min = 0 or abs(coalesce(change_percentage, 0)) >= v_min)
  ),
  ph as (
    select p.test_id, coalesce(pt.test_name, p.test_id) as test_name,
           coalesce(pt.provider_id, p.provider) as provider_id,
           p.old_price, p.new_price, p.change_percentage, p.availability_changed, p.changed_at
    from public.price_history p
    left join public.provider_tests pt on pt.id::text = p.test_id
    where p.changed_at >= v_since
      and (p_provider is null or pt.provider_id = p_provider or lower(p.provider) = lower(p_provider))
      and (v_dir = 'any'
           or (v_dir = 'up' and p.new_price > p.old_price)
           or (v_dir = 'down' and p.new_price < p.old_price))
      and (v_min = 0 or abs(coalesce(p.change_percentage, 0)) >= v_min)
  )
  select jsonb_build_object(
    'movements_total', (select count(*) from mf),
    'movements', coalesce((select jsonb_agg(to_jsonb(x)) from (
        select * from mf order by abs(delta) desc, provider_id, test_name limit v_limit) x), '[]'::jsonb),
    'price_history_total', (select count(*) from ph),
    'price_history_log', coalesce((select jsonb_agg(to_jsonb(y)) from (
        select * from ph order by changed_at desc limit v_limit) y), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$function$;

revoke all on function public.mcp_price_movements(integer, text, text, numeric, integer) from public, anon;
grant execute on function public.mcp_price_movements(integer, text, text, numeric, integer) to authenticated, service_role;
