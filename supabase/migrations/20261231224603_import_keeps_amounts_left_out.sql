-- A second import of a conversion keeps an amount the new file leaves out.
--
-- What was wrong (review pass 2, Crux Control): import_affiliate_conversions()
-- wrote the order value and the commission of the newest file as they came. A
-- network's report of status changes often holds the reference, the date and
-- the status and no amounts, so importing it to mark sales as confirmed or
-- reversed emptied every commission already held, and Revenue fell to £0. The
-- click of a conversion was kept in the same case, and still is. (Review pass 3)
-- A file without a status, such as a report of payments, was read as "pending"
-- and put confirmed and reversed sales back to pending.
--
-- What it does: replaces the function. An empty amount no longer replaces a
-- stored one, and neither does an empty status. An amount that is given, 0
-- included, does. A new conversion with no status is pending. The same holds for two
-- rows of one conversion inside one file.
--   (Review pass 4) A network can send a reversal as a row of its own with a
-- negative amount. Whatever its status says, such a row is a reversal: it never
-- counts as a conversion and never lowers a total by itself. It reverses the
-- sale with the same reference, whole, and the sale keeps its own amounts. The
-- answer gains reversals_alone, the references of the reversed rows that had
-- no sale to reverse, so the page can say so. Of two rows with one date, the
-- reversed one is the later. Arguments, rights and everything else are those of
-- 20261001120000.
--
-- Live data: no row changes. affiliate_conversions held 0 rows on 31/12/2026.
--
-- Undo: run the import_affiliate_conversions() statement of 20261001120000 again.

create or replace function public.import_affiliate_conversions(p_rows jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_total integer := 0;
  v_matched integer := 0;
  v_alone jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'Admin role required' using errcode = '42501';
  end if;

  with src as (
    select
      case when trim(r->>'click_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then lower(trim(r->>'click_id')) end as click_raw,
      trim(r->>'provider_id') as provider_id,
      trim(r->>'network_reference') as network_reference,
      nullif(lower(trim(r->>'status')), '') as status,
      nullif(r->>'order_value_gbp', '')::numeric as order_value_gbp,
      nullif(r->>'commission_gbp', '')::numeric as commission_gbp,
      (r->>'converted_at')::timestamptz as converted_at,
      -- The page joins the rows of one file first, and says when it did.
      coalesce((r->>'sale_in_file')::boolean, false) as sale_in_file
    from jsonb_array_elements(p_rows) r
  ), rows_read as (
    select *, coalesce(order_value_gbp < 0, false) or coalesce(commission_gbp < 0, false) as is_negative from src
  ), dedup as (
    -- One row per (provider_id, network_reference). If duplicates exist and only
    -- one carries a valid click id, max(click_raw) over the partition keeps it.
    -- A status and an amount are those of the newest row that gives one, for the same reason.
    select distinct on (provider_id, network_reference)
      max(click_raw) over (partition by provider_id, network_reference) as click_raw,
      provider_id, network_reference,
      case when bool_or(is_negative) over newest_first then 'reversed'
           else (array_agg(status) filter (where status is not null) over newest_first)[1] end as status,
      (array_agg(order_value_gbp) filter (where order_value_gbp >= 0) over newest_first)[1] as order_value_gbp,
      (array_agg(commission_gbp) filter (where commission_gbp >= 0) over newest_first)[1] as commission_gbp,
      (array_agg(-order_value_gbp) filter (where order_value_gbp < 0) over newest_first)[1] as order_value_taken_back,
      (array_agg(-commission_gbp) filter (where commission_gbp < 0) over newest_first)[1] as commission_taken_back,
      bool_or(sale_in_file or not (is_negative or status is not distinct from 'reversed')) over newest_first as sale_in_file,
      converted_at
    from rows_read
    where provider_id <> '' and network_reference <> ''
    window newest_first as (partition by provider_id, network_reference
      order by converted_at desc, (is_negative or status is not distinct from 'reversed') desc
      rows between unbounded preceding and unbounded following)
    order by provider_id, network_reference, converted_at desc
  ), resolved as (
    select d.provider_id, d.network_reference, d.converted_at, c.click_id,
      -- What was taken back is the amount only where no sale gives one.
      coalesce(d.order_value_gbp, held.order_value_gbp, d.order_value_taken_back) as order_value_gbp,
      coalesce(d.commission_gbp, held.commission_gbp, d.commission_taken_back) as commission_gbp,
      not d.sale_in_file and held.network_reference is null as had_no_sale,
      -- Left out is not pending: the status already held stays.
      coalesce(d.status, held.status, 'pending') as status
    from dedup d
    left join public.affiliate_conversions held
      on held.provider_id = d.provider_id and held.network_reference = d.network_reference
    left join public.affiliate_clicks c on c.click_id = d.click_raw::uuid
  ), up as (
    insert into public.affiliate_conversions
      (click_id, provider_id, network_reference, status, order_value_gbp, commission_gbp, converted_at)
    select click_id, provider_id, network_reference, status, order_value_gbp, commission_gbp, converted_at
    from resolved
    on conflict (provider_id, network_reference) do update set
      click_id = coalesce(excluded.click_id, public.affiliate_conversions.click_id),
      status = excluded.status,
      -- Left out is not zero: the amount already held stays.
      order_value_gbp = coalesce(excluded.order_value_gbp, public.affiliate_conversions.order_value_gbp),
      commission_gbp = coalesce(excluded.commission_gbp, public.affiliate_conversions.commission_gbp),
      converted_at = excluded.converted_at,
      imported_at = now()
    returning click_id
  )
  select count(*), count(click_id),
    (select coalesce(jsonb_agg(network_reference order by network_reference), '[]'::jsonb)
     from resolved where status = 'reversed' and had_no_sale)
  into v_total, v_matched, v_alone from up;

  return jsonb_build_object('imported', v_total, 'matched', v_matched, 'unmatched', v_total - v_matched,
    'reversals_alone', v_alone);
end;
$$;
revoke all on function public.import_affiliate_conversions(jsonb) from public, anon;
grant execute on function public.import_affiliate_conversions(jsonb) to authenticated;
