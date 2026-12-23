-- Adds two listing pages to the ten-minute health check (site owner's decision,
-- 23/12/2026). The check probed only the homepage, so a listing page could fail
-- while every alert stayed quiet.
--
-- The pages are /tests/thyroid (the address /thyroid now redirects to) and
-- /tests/vitamins (a separate route, so between them they cover both listing
-- templates). Both are live today and stay after the consolidation redirects,
-- so this migration is safe to apply before or after the next Lovable publish.
--
-- A page passes when it answers 200, is not Lovable's "no published build"
-- placeholder, and does not carry the router's x-mhc-degraded header (set when
-- a catalogue read failed and the page showed no tests). pg_net keeps a body
-- only up to its first NUL character, and TanStack's embedded router state
-- contains one, so the check reads the status and headers, not the page text.
--
-- Like 20261216023436, this patches the function production runs in place and
-- stops if any fragment is not found exactly once.
do $$
declare
  v_def text := pg_get_functiondef('public.system_health_check()'::regprocedure);
  v_old text[] := array[
    $a$    'https://myhealthcheckup.co.uk/'
  ];
$a$,
    $b$    elsif v_probe.probe_id = 'ai_engine' then
$b$,
    $c$      'label', case when v_probe.probe_id = 'ai_engine' then 'AI test finder (ai-human-context)'
        else 'Public site ' || substr(v_probe.probe_id, 6) end,
$c$,
    $d$      set request_id = excluded.request_id, requested_at = excluded.requested_at;
  end loop;
$d$
  ];
  v_new text[] := array[
    $a$    'https://myhealthcheckup.co.uk/'
  ];
  -- Listing pages, probed as page:<url>. They read the test catalogue.
  v_pages constant text[] := array[
    'https://myhealthcheckup.co.uk/tests/thyroid',
    'https://myhealthcheckup.co.uk/tests/vitamins'
  ];
$a$,
    $b$    elsif v_probe.probe_id like 'page:%' then
      -- A listing page must answer 200 with its test data. pg_net keeps the
      -- body only up to the first NUL, so read the status and headers.
      v_ok := v_resp.status_code = 200
        and coalesce(v_resp.headers->>'x-lovable-serve-error', v_resp.headers->>'X-Lovable-Serve-Error', '') = ''
        and coalesce(v_resp.headers->>'x-mhc-degraded', v_resp.headers->>'X-Mhc-Degraded', '') = ''
        and coalesce(v_resp.content, '') !~* 'no published build';
      v_detail := case
        when v_ok then null
        when coalesce(v_resp.content, '') ~* 'no published build'
          or coalesce(v_resp.headers->>'x-lovable-serve-error', v_resp.headers->>'X-Lovable-Serve-Error', '') <> ''
          then format('The page answered %s: Lovable reports no published build. Republish the project in Lovable.', v_resp.status_code)
        when v_resp.status_code = 200
          then 'The page loaded, but its test catalogue failed to load (x-mhc-degraded), so it showed no tests.'
        else format('The page answered %s.', v_resp.status_code)
      end;
    elsif v_probe.probe_id = 'ai_engine' then
$b$,
    $c$      'label', case when v_probe.probe_id = 'ai_engine' then 'AI test finder (ai-human-context)'
        when v_probe.probe_id like 'page:%' then 'Public page ' || substr(v_probe.probe_id, 6)
        else 'Public site ' || substr(v_probe.probe_id, 6) end,
$c$,
    $d$      set request_id = excluded.request_id, requested_at = excluded.requested_at;
  end loop;
  foreach v_url in array v_pages loop
    v_id := 'page:' || v_url;
    insert into public.system_health_probes (probe_id, request_id, requested_at)
    values (v_id, net.http_get(
        url := v_url,
        headers := jsonb_build_object('User-Agent', 'myhealthcheckup-health-check/1.0'),
        timeout_milliseconds := 30000), v_now)
    on conflict (probe_id) do update
      set request_id = excluded.request_id, requested_at = excluded.requested_at;
  end loop;
$d$
  ];
  i int;
begin
  for i in 1 .. array_length(v_old, 1) loop
    if (length(v_def) - length(replace(v_def, v_old[i], ''))) / length(v_old[i]) <> 1 then
      raise exception 'system_health_check fragment % not found exactly once; function changed since inspection', i;
    end if;
    v_def := replace(v_def, v_old[i], v_new[i]);
  end loop;
  execute v_def;
end $$;
