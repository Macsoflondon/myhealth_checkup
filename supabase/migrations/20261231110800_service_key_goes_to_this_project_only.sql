-- call_edge_with_service_role() sends the service key to this project's own
-- functions and to no other address.
-- (Platform audit of 30/12/2026: DB-11.)
--
-- Why: the function reads the service key from Vault and posts it, as the
-- apikey and Authorization headers, to whatever URL it is given. It checked
-- nothing about p_url, so one wrong URL in a scheduled job would have posted
-- the key to another host. Its sibling call_edge_with_automations() refuses a
-- URL outside supabase.co.
--
-- Who calls it, read on 30/12/2026: 13 scheduled jobs and
-- private.queue_alert_email(). Each passes
-- https://clvuioagsgfadynuvodj.supabase.co/functions/v1/<function>. Only
-- postgres and service_role may execute it.
--
-- After this a URL that is not a function of this project raises, before the
-- key is read. The check is narrower than the sibling's on purpose: any
-- supabase.co project would otherwise do, and that includes one that is not
-- ours. Everything below the check is the live body.
--
-- Live data: none changed. The 14 callers pass the check.
--
-- Undo: run this definition again without the first "if".

create or replace function public.call_edge_with_service_role(p_url text, p_body jsonb default '{}'::jsonb)
 returns bigint
 language plpgsql
 security definer
 set search_path to 'public', 'vault'
as $function$
declare
  v_key text;
  v_request_id bigint;
begin
  if p_url is null
     or p_url !~ '^https://clvuioagsgfadynuvodj\.(supabase\.co/functions/v1|functions\.supabase\.co)/[A-Za-z0-9_-]+([/?].*)?$' then
    raise exception 'Refusing to send the service role key to a URL that is not a function of this project';
  end if;

  select decrypted_secret
    into v_key
  from vault.decrypted_secrets
  where name = 'service_role_key'
  limit 1;

  if v_key is null or length(v_key) = 0 then
    raise exception 'Missing Vault secret: service_role_key';
  end if;

  select net.http_post(
    url := p_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', v_key,
      'Authorization', 'Bearer ' || v_key
    ),
    body := coalesce(p_body, '{}'::jsonb),
    timeout_milliseconds := 120000
  )
  into v_request_id;

  return v_request_id;
end;
$function$;
