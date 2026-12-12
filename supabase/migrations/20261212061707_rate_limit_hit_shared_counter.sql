create or replace function public.rate_limit_hit(
  p_endpoint text,
  p_client_key text,
  p_limit integer,
  p_window_seconds integer default 60
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bucket timestamptz;
  v_count integer;
begin
  if p_endpoint is null or length(p_endpoint) not between 1 and 100
     or p_client_key is null or length(p_client_key) not between 1 and 200
     or p_limit is null or p_limit < 1
     or p_window_seconds is null or p_window_seconds not between 1 and 3600 then
    raise exception 'Invalid rate limit arguments' using errcode = '22023';
  end if;

  v_bucket := to_timestamp(
    floor(extract(epoch from clock_timestamp()) / p_window_seconds) * p_window_seconds
  );

  perform pg_advisory_xact_lock(hashtextextended(p_endpoint || '|' || p_client_key, 0));

  update public.api_rate_limits
     set request_count = request_count + 1
   where endpoint = p_endpoint
     and client_key = p_client_key
     and window_start = v_bucket
  returning request_count into v_count;

  if v_count is null then
    insert into public.api_rate_limits (endpoint, client_key, window_start, request_count)
    values (p_endpoint, p_client_key, v_bucket, 1);
    v_count := 1;
  end if;

  return v_count <= p_limit;
end;
$$;

revoke all on function public.rate_limit_hit(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, text, integer, integer) to service_role;

comment on function public.rate_limit_hit(text, text, integer, integer) is
  'Fixed-window rate limit shared by every edge isolate. Returns true while the caller is within p_limit hits per p_window_seconds. service_role only. client_key must be an HMAC of the client IP, never the raw IP.';
