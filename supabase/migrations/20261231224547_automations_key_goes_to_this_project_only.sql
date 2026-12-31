-- call_edge_with_automations() sends the automations key to this project's own
-- functions and to no other address.
-- (Fix pass of 31/12/2026: LEAD-22, the sibling of DB-11.)
--
-- Why: the function reads the Vault entry automations_apikey and posts it in
-- six headers (apikey, Authorization, x-api-key, x-automation-key,
-- x-cron-key, x-cron-secret) to the URL it is given. Its check accepted any
-- project on supabase.co, so one wrong project name in a scheduled job would
-- have handed the key to a project that is not ours. Migration
-- 20261231224512 closed the same gap for call_edge_with_service_role().
--
-- Who calls it, read on 31/12/2026 (cron.job, and every function body in the
-- database): one scheduled job and no database function.
--   aggregate-provider-blogs  0 4 * * *
--     select public.call_edge_with_automations(
--       'https://clvuioagsgfadynuvodj.supabase.co/functions/v1/blog-aggregate',
--       '{"source":"pg_cron"}'::jsonb);
-- That URL passes the new check. Only postgres, service_role and
-- supabase_admin may execute the function, and that is unchanged.
--
-- After this a URL that is not a function of this project raises, before the
-- key is read. Everything below the check is the live body: the function is
-- not a definer function and keeps its search path.
--
-- Live data: none changed.
--
-- Undo: run this definition again with the old first test,
--   p_url !~ '^https://[a-z0-9-]+\.(supabase\.co|functions\.supabase\.co)/'

create or replace function public.call_edge_with_automations(p_url text, p_body jsonb default '{}'::jsonb)
 returns bigint
 language plpgsql
 set search_path to 'public', 'vault'
as $function$
declare
  v_key text;
  v_request_id bigint;
begin
  if p_url is null
     or p_url !~ '^https://clvuioagsgfadynuvodj\.(supabase\.co/functions/v1|functions\.supabase\.co)/[A-Za-z0-9_-]+([/?].*)?$' then
    raise exception 'Refusing to send the automations key to a URL that is not a function of this project';
  end if;

  select decrypted_secret
    into v_key
  from vault.decrypted_secrets
  where name = 'automations_apikey'
  limit 1;

  if v_key is null or length(v_key) = 0 then
    raise exception 'Missing Vault secret: automations_apikey';
  end if;

  select net.http_post(
    url := p_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', v_key,
      'Authorization', 'Bearer ' || v_key,
      'x-api-key', v_key,
      'x-automation-key', v_key,
      'x-cron-key', v_key,
      'x-cron-secret', v_key
    ),
    body := coalesce(p_body, '{}'::jsonb)
  )
  into v_request_id;

  return v_request_id;
end;
$function$;
