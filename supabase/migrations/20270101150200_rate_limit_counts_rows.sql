-- rate_limit_add(): the shared counter, for a request that brings several
-- rows at once.
-- (Fix pass of 31/12/2026: cc-security-20.)
--
-- Why: csp-report limits each address to 200 an hour through
-- rate_limit_hit(), which adds one for each request. One request may carry 20
-- reports, so the limit let one address store 4,000 rows an hour. The limit
-- is meant for rows.
--
-- What it does: the same as rate_limit_hit(), with the same lock, table and
-- window, but adds p_amount instead of one. It answers true while the count,
-- with this request's rows in it, is within the limit. A refused request
-- stays counted, as a refused hit does.
--
-- Who may call it: the service role (csp-report). Closed to visitors and
-- sessions, like rate_limit_hit().
--
-- Live data: none changed. Counters are deleted an hour after their window
-- (cleanup-rate-limits-hourly).
--
-- Undo: drop function public.rate_limit_add(text, text, integer, integer, integer);

create or replace function public.rate_limit_add(
  p_endpoint text,
  p_client_key text,
  p_limit integer,
  p_window_seconds integer,
  p_amount integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_bucket timestamptz;
  v_count integer;
begin
  if p_endpoint is null or length(p_endpoint) not between 1 and 100
     or p_client_key is null or length(p_client_key) not between 1 and 200
     or p_limit is null or p_limit < 1
     or p_window_seconds is null or p_window_seconds not between 1 and 3600
     or p_amount is null or p_amount not between 1 and 1000 then
    raise exception 'Invalid rate limit arguments' using errcode = '22023';
  end if;

  v_bucket := to_timestamp(
    floor(extract(epoch from clock_timestamp()) / p_window_seconds) * p_window_seconds
  );

  -- The lock rate_limit_hit() takes, so both count one caller exactly.
  perform pg_advisory_xact_lock(hashtextextended(p_endpoint || '|' || p_client_key, 0));

  update public.api_rate_limits
     set request_count = request_count + p_amount
   where endpoint = p_endpoint
     and client_key = p_client_key
     and window_start = v_bucket
  returning request_count into v_count;

  if v_count is null then
    insert into public.api_rate_limits (endpoint, client_key, window_start, request_count)
    values (p_endpoint, p_client_key, v_bucket, p_amount);
    v_count := p_amount;
  end if;

  return v_count <= p_limit;
end;
$function$;

revoke all on function public.rate_limit_add(text, text, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_add(text, text, integer, integer, integer) to service_role;
