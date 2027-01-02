-- One statement counts a hit in a rolling 24 hours (edge-public-9).
--
-- The daily limits of the AI tools read a counter row, then updated it only if
-- nobody had changed it in between. Of two requests in the same moment one lost,
-- and the shared ceiling answered it as if the day's 1,000 calls were used up:
-- the visitor got no AI and ai_operation_logs recorded a ceiling nobody reached.
--
-- daily_limit_hit() takes the counter's advisory lock, as rate_limit_hit() does
-- for windows of up to an hour, so every hit is counted once. A hit over the
-- limit is refused and not added. The rows are the ones the functions already
-- keep in api_rate_limits: a window opens with its first hit and lasts 24 hours.
-- The hourly cleanup keeps rows whose endpoint ends in "-daily" for 25 hours, so
-- any other name is refused here.
--
-- Changes no data. To undo:
--   drop function public.daily_limit_hit(text, text, integer);
-- after the functions that call it are back on their old version. Until then
-- they treat the missing function as a counter that is down.

create or replace function public.daily_limit_hit(
  p_endpoint text,
  p_client_key text,
  p_limit integer
) returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_now timestamptz;
  v_id uuid;
  v_count integer;
  v_start timestamptz;
begin
  if p_endpoint is null or p_endpoint not like '%-daily' or length(p_endpoint) > 100
     or p_client_key is null or length(p_client_key) not between 1 and 200
     or p_limit is null or p_limit < 1 then
    raise exception 'Invalid daily limit arguments' using errcode = '22023';
  end if;

  -- Serialise hits on the same counter, so none is lost and none counts twice.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_endpoint || '|' || p_client_key, 0));
  v_now := pg_catalog.clock_timestamp();

  select r.id, r.request_count, r.window_start
    into v_id, v_count, v_start
  from public.api_rate_limits r
  where r.endpoint = p_endpoint and r.client_key = p_client_key
  order by r.window_start desc
  limit 1;

  if v_id is null then
    insert into public.api_rate_limits (endpoint, client_key, window_start, request_count)
    values (p_endpoint, p_client_key, v_now, 1);
    return 1;
  end if;
  if v_start <= v_now - interval '24 hours' then
    update public.api_rate_limits set request_count = 1, window_start = v_now where id = v_id;
    return 1;
  end if;
  if v_count >= p_limit then
    return 0;
  end if;
  update public.api_rate_limits set request_count = request_count + 1
  where id = v_id
  returning request_count into v_count;
  return v_count;
end;
$$;

revoke all on function public.daily_limit_hit(text, text, integer) from public, anon, authenticated;
grant execute on function public.daily_limit_hit(text, text, integer) to service_role;

comment on function public.daily_limit_hit(text, text, integer) is
  'Counts one hit in a rolling 24 hours and answers the count, or 0 when p_limit is already used up (the hit is not added). service_role only. The endpoint ends in -daily. client_key is a keyed hash, never a raw address or account id.';
