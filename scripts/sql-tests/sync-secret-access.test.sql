-- Who can read the secret, and how the function runs. Run through run-sync-secret.sh only.
do $$
begin
  if has_function_privilege('anon', 'public.mhc_sync_secret()', 'execute')
     or has_function_privilege('authenticated', 'public.mhc_sync_secret()', 'execute')
     or not has_function_privilege('service_role', 'public.mhc_sync_secret()', 'execute') then
    raise exception 'FAIL: only service_role may call mhc_sync_secret()';
  end if;
  if not exists (select 1 from pg_proc where oid = 'public.mhc_sync_secret()'::regprocedure
                  and prosecdef and provolatile = 's' and proconfig = array['search_path=""']) then
    raise exception 'FAIL: mhc_sync_secret() must stay stable, security definer, empty search path';
  end if;
end $$;
