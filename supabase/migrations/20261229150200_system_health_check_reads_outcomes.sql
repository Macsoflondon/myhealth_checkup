-- The health check reads outcomes, and emails once per problem.
--
-- What was wrong:
--  - "Scheduled job ... ok" meant only that pg_cron had run the SQL.
--  - EDGE (sports-blood-tests), the ninth provider, had no price sync check.
--  - ai_engine was "ok" while every real request failed on 8 and 12 December,
--    because it only checks that the function answers.
--  - An alert type with no recipient, and an email the email service refused,
--    showed nowhere.
--  - Checks of jobs that no longer exist stayed for ever.
--
-- What changes: cron:* comes from private.scheduled_job_outcomes(), the provider
-- list from mhc_price_sync_jobs(), and there are new checks ai:<feature>,
-- alert_routing, alert_delivery, catalogue_copy and provider_blogs. Emails follow the stored
-- state: one when a problem starts, a reminder a day for three days, then one a
-- week, and one when it works again. Failed jobs go out as cron_failure, at most
-- one such email an hour. Everything else goes out as system_down at once.
--
-- Live rows changed: none here. The first run deletes one row,
-- cron:security-scan-snapshot-hourly, whose job was removed in November.
-- Undo: run 20261016190000, 20261214034635, 20261216023436, 20261223090000 and
-- 20261214034310 again (their function statements), then drop
-- private.queue_alert_email(text, text, text[]), private.short_list(text[]) and
-- private.alert_email_log.
-- Tests: scripts/sql-tests/run-system-health.sh

-- When each kind of email last went out, so one cause gives one email.
create table if not exists private.alert_email_log (
  kind text primary key,
  last_sent_at timestamptz not null
);
alter table private.alert_email_log enable row level security;
revoke all on private.alert_email_log from public, anon, authenticated, service_role;

-- Hands one alert to security-alert-notify, which records what became of it. When
-- it cannot even be handed over (no key, as on a preview copy), that is recorded
-- here and the health check carries on.
create or replace function private.queue_alert_email(p_type text, p_subject text, p_lines text[])
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  perform public.call_edge_with_service_role(
    'https://clvuioagsgfadynuvodj.supabase.co/functions/v1/security-alert-notify',
    jsonb_build_object('alert_type', p_type, 'subject', left(p_subject, 200),
      'lines', to_jsonb(p_lines), 'started_at', now()));
  return true;
exception when others then
  insert into public.alert_deliveries (alert_type, subject, outcome, error)
  values (p_type, left(p_subject, 300), 'failed',
    left('The email could not be handed over: ' || sqlerrm, 500));
  return false;
end;
$$;
revoke all on function private.queue_alert_email(text, text, text[]) from public, anon, authenticated, service_role;

-- "A, B, C and 4 more", for email subjects.
create or replace function private.short_list(p_items text[])
returns text
language sql
immutable
set search_path = ''
as $$
  select array_to_string(p_items[1:3], ', ')
    || case when cardinality(p_items) > 3 then format(' and %s more', cardinality(p_items) - 3) else '' end
$$;
revoke all on function private.short_list(text[]) from public, anon, authenticated, service_role;

create or replace function public.system_health_check()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_now constant timestamptz := now();
  v_sites constant text[] := array[
    'https://www.myhealthcheckup.co.uk/',
    'https://myhealthcheckup.co.uk/'
  ];
  -- Listing pages, probed as page:<url>. They read the test catalogue.
  v_pages constant text[] := array[
    'https://myhealthcheckup.co.uk/tests/thyroid',
    'https://myhealthcheckup.co.uk/tests/vitamins'
  ];
  v_ai_url constant text :=
    'https://clvuioagsgfadynuvodj.supabase.co/functions/v1/ai-human-context';
  v_agent constant jsonb := '{"User-Agent": "myhealthcheckup-health-check/1.0"}';
  -- One email and no reminders: routing may be the owner's own choice, a failed
  -- email cannot be emailed about, and a provider may have closed its blog. All
  -- three stay visible.
  v_no_reminder constant text[] := array['alert_routing', 'alert_delivery', 'provider_blogs'];
  v_url text;
  v_id text;
  v_probe record;
  v_resp record;
  v_ok boolean;
  v_detail text;
  v_lovable boolean;
  -- This run's verdicts: {check_id, label, ok, detail} and either threshold (the
  -- number of failed checks in a row before it counts as down) or counts and
  -- fails (decided by the source). ok is null when there is no verdict yet.
  v_results jsonb := '[]';
  v_more jsonb;
  v_type text;
  v_new record;
  v_old record;
  v_up record;
  v_alerted_down integer := 0;
  v_reminded integer := 0;
  v_recovered integer := 0;
  r record;
begin
  -- 1. HTTP probes requested by the previous run.
  for v_probe in select * from public.system_health_probes loop
    select h.status_code, h.headers, h.content, h.timed_out, h.error_msg
      into v_resp
    from net._http_response h where h.id = v_probe.request_id;

    if not found then
      -- Still pending, or pg_net already purged it.
      v_ok := case when v_probe.requested_at < v_now - interval '5 minutes' then false end;
      v_detail := case when not v_ok then 'No response within five minutes.' end;
    elsif v_resp.timed_out or v_resp.status_code is null then
      v_ok := false;
      v_detail := coalesce('The request failed: ' || left(v_resp.error_msg, 200), 'The request timed out.');
    elsif v_probe.probe_id = 'ai_engine' then
      -- The empty request is refused with 400 by a working function; 500 means
      -- a missing setting. Whether real requests are answered is ai:<feature>.
      v_ok := v_resp.status_code in (200, 400, 401, 429);
      v_detail := case when not v_ok then format('ai-human-context answered %s: %s', v_resp.status_code,
        left(regexp_replace(coalesce(v_resp.content, ''), '\s+', ' ', 'g'), 200)) end;
    else
      -- pg_net keeps a body only up to the first NUL, so a page is judged by its
      -- status and headers. x-mhc-degraded: the page loaded without its tests.
      v_lovable := coalesce(v_resp.content, '') ~* 'no published build'
        or coalesce(v_resp.headers ->> 'x-lovable-serve-error', v_resp.headers ->> 'X-Lovable-Serve-Error', '') <> '';
      if v_probe.probe_id like 'page:%' then
        v_ok := v_resp.status_code = 200 and not v_lovable
          and coalesce(v_resp.headers ->> 'x-mhc-degraded', v_resp.headers ->> 'X-Mhc-Degraded', '') = '';
      else
        v_ok := v_resp.status_code between 200 and 399 and not v_lovable;
      end if;
      v_detail := case
        when v_ok then null
        when v_lovable then format('The %s answered %s: Lovable reports no published build. Republish the project in Lovable.',
          case when v_probe.probe_id like 'page:%' then 'page' else 'host' end, v_resp.status_code)
        when v_resp.status_code = 200
          then 'The page loaded, but its test catalogue failed to load (x-mhc-degraded), so it showed no tests.'
        else format('The %s answered %s.',
          case when v_probe.probe_id like 'page:%' then 'page' else 'host' end, v_resp.status_code)
      end;
    end if;

    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'check_id', v_probe.probe_id,
      'label', case when v_probe.probe_id = 'ai_engine' then 'AI test finder (ai-human-context)'
        when v_probe.probe_id like 'page:%' then 'Public page ' || substr(v_probe.probe_id, 6)
        else 'Public site ' || substr(v_probe.probe_id, 6) end,
      'ok', v_ok, 'detail', v_detail, 'threshold', 2));
  end loop;

  -- 2. Request this run's probes, and forget those no longer listed.
  delete from public.system_health_probes p
   where p.probe_id <> 'ai_engine'
     and p.probe_id <> all (select 'site:' || u from unnest(v_sites) u
                            union all select 'page:' || u from unnest(v_pages) u);
  -- A preview copy holds no service key. It must not call the live site, so it
  -- requests nothing. Only the name of the key is read here.
  if exists (select 1 from vault.secrets k where k.name = 'service_role_key') then
    for v_id, v_url in
      select 'site:' || u, u from unnest(v_sites) u
      union all select 'page:' || u, u from unnest(v_pages) u
    loop
      insert into public.system_health_probes (probe_id, request_id, requested_at)
      values (v_id, net.http_get(url := v_url, headers := v_agent, timeout_milliseconds := 30000), v_now)
      on conflict (probe_id) do update
        set request_id = excluded.request_id, requested_at = excluded.requested_at;
    end loop;
    insert into public.system_health_probes (probe_id, request_id, requested_at)
    values ('ai_engine', net.http_post(url := v_ai_url, body := '{}'::jsonb,
        headers := v_agent || '{"Content-Type": "application/json"}', timeout_milliseconds := 30000), v_now)
    on conflict (probe_id) do update
      set request_id = excluded.request_id, requested_at = excluded.requested_at;
  else
    delete from public.system_health_probes p where p.probe_id is not null;
  end if;

  -- 3. Price sync: every provider that has a sync job needs a run that read
  -- something in the last 13 hours. How each single run went is cron:<job>.
  select coalesce(jsonb_agg(jsonb_build_object(
           'check_id', 'price_sync:' || p.provider_id,
           'label', 'Price sync: ' || p.provider_id,
           'ok', s.last_good is not null and s.last_good > v_now - interval '13 hours',
           'detail', case when s.last_good is null or s.last_good <= v_now - interval '13 hours'
             then format('No successful sync since %s.',
               coalesce(to_char(s.last_good at time zone 'Europe/London', 'DD/MM/YYYY HH24:MI'), 'records began')) end,
           'threshold', 1) order by p.provider_id), '[]')
    into v_more
  from (select distinct j.provider_id from public.mhc_price_sync_jobs() j) p
  left join lateral (
    select max(q.started_at) as last_good from public.scrape_runs q
    where q.provider_id = p.provider_id and q.status in ('success', 'partial')
      and q.started_at > v_now - interval '30 days'
  ) s on true;
  v_results := v_results || v_more;

  -- 4. Scheduled jobs: what each one really did.
  select coalesce(jsonb_agg(jsonb_build_object(
           'check_id', 'cron:' || o.jobname,
           'label', 'Scheduled job ' || o.jobname,
           'ok', o.ok, 'detail', o.detail,
           'counts', o.counts, 'fails', o.failed_runs, 'last_run_at', o.last_run_at)), '[]')
    into v_more
  from private.scheduled_job_outcomes() o;
  v_results := v_results || v_more;

  -- 5. AI OS hourly sync, and enabled plugins: down when the last two failed.
  select jsonb_build_array(jsonb_build_object(
           'check_id', 'os_plugins_sync',
           'label', 'AI OS hourly sync',
           'ok', coalesce(max(l.started_at) > v_now - interval '3 hours', false),
           'detail', case when coalesce(max(l.started_at), '-infinity') <= v_now - interval '3 hours'
             then format('No AI OS sync logged since %s.',
               coalesce(to_char(max(l.started_at) at time zone 'Europe/London', 'DD/MM/YYYY HH24:MI'), 'records began')) end,
           'threshold', 1))
    into v_more
  from public.os_plugin_sync_log l;
  v_results := v_results || v_more;

  select coalesce(jsonb_agg(x.item), '[]') into v_more
  from (
    select jsonb_build_object(
             'check_id', 'plugin:' || s.plugin_id,
             'label', 'AI OS plugin ' || s.plugin_id,
             'ok', not (count(*) = 2 and bool_and(l.status = 'error')),
             'detail', case when count(*) = 2 and bool_and(l.status = 'error')
               then left(max(l.message) filter (where l.rn = 1), 500) end,
             'threshold', 1) as item
    from public.os_plugin_settings s
    join lateral (
      select g.status, g.message, row_number() over (order by g.started_at desc) as rn
      from public.os_plugin_sync_log g
      where g.plugin_id = s.plugin_id and g.status in ('ok', 'error')
      order by g.started_at desc limit 2
    ) l on true
    where s.enabled and s.plugin_id <> 'site_status'
    group by s.plugin_id
  ) x;
  v_results := v_results || v_more;

  -- 6. AI features, judged by their newest real requests. success is null when
  -- no call was made. A refused or cut-short answer is about one request. Rows
  -- of the engines used before Claude say nothing about today's. A missing key,
  -- an empty account or a refused key fails everyone, so one such row is enough.
  select coalesce(jsonb_agg(jsonb_build_object(
           'check_id', 'ai:' || q.job_type,
           'label', 'AI requests: ' || case q.job_type
             when 'ai-human-context' then 'test finder'
             when 'hidden-gap-detector' then 'gap detector'
             when 'site-assistant' then 'site assistant'
             when 'ai-test-mapper' then 'test mapper'
             when 'os-ai-briefing' then 'Command centre briefing'
             else q.job_type end,
           'ok', q.success,
           'counts', coalesce(q.cause in ('not_configured', 'out_of_credits', 'access_denied'), false) or q.previous_failed,
           'fails', case when q.success then 0 when q.previous_failed then 2 else 1 end,
           'detail', case when not q.success then format('The last request, on %s, got no answer from Claude: %s.%s',
             to_char(q.created_at at time zone 'Europe/London', 'DD/MM/YYYY HH24:MI'),
             case q.cause
               when 'not_configured' then 'no AI key is set'
               -- Calls go through Lovable unless the owner set his own key.
               when 'out_of_credits' then case q.route when 'anthropic'
                 then 'the Anthropic account has no credit left'
                 else 'the Lovable workspace has no AI credits left' end
               when 'access_denied' then case q.route when 'anthropic'
                 then 'Anthropic refused the API key'
                 else 'the Lovable AI service refused the key' end
               when 'rate_limited' then 'the AI service limited the number of requests'
               when 'overloaded' then 'the AI service was overloaded'
               when 'timeout' then 'the answer took too long'
               when 'network' then 'the AI service could not be reached'
               when 'service_error' then 'the AI service returned an error'
               when 'bad_request' then 'the AI service rejected the request'
               when 'invalid_output' then 'the answer was not in the expected format'
               else coalesce(q.cause, 'no cause was recorded') end,
             case when q.error_type = 'ai_fallback_used' then ' The visitor got the keyword result.' else '' end) end)), '[]')
    into v_more
  from (
    select a.job_type, a.success, a.error_type, a.created_at,
           a.metadata ->> 'failure' as cause, a.metadata ->> 'route' as route,
           coalesce(not lead(a.success) over w, false) as previous_failed,
           row_number() over w as rn
    from public.ai_operation_logs a
    where a.created_at > v_now - interval '90 days'
      and a.success is not null
      and coalesce(a.metadata ->> 'failure', '') not in ('refused', 'truncated')
      and coalesce(a.model, '') !~* '^(gpt|openai/|google/)'
    window w as (partition by a.job_type order by a.created_at desc)
  ) q
  where q.rn = 1;
  v_results := v_results || v_more;

  -- 7. The copy of the catalogue the site reads. It is rebuilt at least hourly.
  select jsonb_build_array(jsonb_build_object(
           'check_id', 'catalogue_copy',
           'label', 'Catalogue shown on the site',
           'ok', coalesce(max(c.refreshed_at) > v_now - interval '90 minutes', false),
           'detail', case when coalesce(max(c.refreshed_at), '-infinity') <= v_now - interval '90 minutes'
             then format('The copy of the catalogue that visitors see was last rebuilt %s.',
               coalesce('at ' || to_char(max(c.refreshed_at) at time zone 'Europe/London', 'DD/MM/YYYY HH24:MI'), 'never')) end,
           'threshold', 1))
    into v_more
  from cache.catalogue_refresh_state c;
  v_results := v_results || v_more;

  -- A provider whose blog has given nothing for three days. Posts carry the last
  -- time the daily job saw them.
  select coalesce(jsonb_agg(jsonb_build_object(
           'check_id', 'provider_blogs',
           'label', 'Provider blogs',
           'ok', q.quiet is null,
           'detail', case when q.quiet is not null then format('Nothing new or old read from: %s.', q.quiet) end,
           'threshold', 1)), '[]')
    into v_more
  from (
    select string_agg(format('%s (last read %s)', b.provider_id, to_char(b.seen at time zone 'Europe/London', 'DD/MM/YYYY')),
             ', ' order by b.provider_id) filter (where b.seen < v_now - interval '3 days') as quiet
    from (select g.provider_id, max(g.last_seen_at) as seen
            from public.provider_blog_posts g group by g.provider_id) b
    having count(*) > 0
  ) q;
  v_results := v_results || v_more;

  -- 8. Alerts themselves: a type nobody receives, and an email that did not go.
  select jsonb_build_array(jsonb_build_object(
           'check_id', 'alert_routing',
           'label', 'Alert routing',
           'ok', count(*) = 0,
           'detail', case when count(*) > 0
             then format('No enabled recipient for: %s. Choose one in Alert routing.', string_agg(t.type, ', ' order by t.place)) end,
           'threshold', 1))
    into v_more
  from unnest(private.routed_alert_types()) with ordinality t(type, place)
  where not exists (select 1 from public.security_alert_recipients p
                    where p.enabled and t.type = any (p.alert_types));
  v_results := v_results || v_more;

  select jsonb_build_array(jsonb_build_object(
           'check_id', 'alert_delivery',
           'label', 'Alert emails',
           'ok', q.ok, 'detail', q.detail, 'threshold', 1))
    into v_more
  from (
    -- An email handed over ten minutes ago must have left a record by now. Not
    -- judged before the first record: the email function may be the older one,
    -- which kept none.
    select false as ok, format('The alert handed over at %s left no record: the email function did not answer.',
             to_char(h.handed at time zone 'Europe/London', 'DD/MM/YYYY HH24:MI')) as detail, 1 as place
    from (select max(e.last_sent_at) as handed from private.alert_email_log e
          where e.last_sent_at < v_now - interval '9 minutes') h
    where h.handed > v_now - interval '7 days'
      and exists (select 1 from public.alert_deliveries)
      and not exists (select 1 from public.alert_deliveries d where d.created_at >= h.handed)
    union all
    -- One that did not go since the last run, else the newest one: a good email
    -- in the same minute must not hide a lost one. The subject says what was
    -- lost, because the lost alert is not sent again before its reminder.
    select d.outcome = 'sent',
           case when d.outcome <> 'sent' then format('The alert "%s", on %s, did not go: %s', d.subject,
             to_char(d.created_at at time zone 'Europe/London', 'DD/MM/YYYY HH24:MI'),
             coalesce(d.error, 'no reason was recorded.')) end, 2
    from (select * from public.alert_deliveries a
           order by (a.outcome <> 'sent' and a.created_at > v_now - interval '11 minutes') desc,
                    a.created_at desc limit 1) d
    order by place limit 1
  ) q;
  v_results := v_results || coalesce(v_more, '[]');

  -- 9. Store this run's verdicts.
  for r in
    select h.*, st.status as prev_status, st.consecutive_failures as prev_failures
    from jsonb_to_recordset(v_results) as h(check_id text, label text, ok boolean, detail text,
      threshold integer, counts boolean, fails integer, last_run_at timestamptz)
    left join public.system_health_state st on st.check_id = h.check_id
  loop
    if r.ok is null then
      update public.system_health_state s
         set last_run_at = coalesce(r.last_run_at, s.last_run_at)
       where s.check_id = r.check_id;
      continue;
    end if;
    insert into public.system_health_state as s (check_id, label, status, detail,
      consecutive_failures, failing_since, last_checked_at, last_run_at)
    values (r.check_id, r.label,
      case
        when r.ok then 'ok'
        when r.prev_status = 'down' then 'down'
        when coalesce(r.counts, coalesce(r.prev_failures, 0) + 1 >= r.threshold) then 'down'
        else 'ok' end,
      case when not r.ok then left(coalesce(r.detail, 'It failed and gave no reason.'), 1000) end,
      case when r.ok then 0 else coalesce(r.fails, coalesce(r.prev_failures, 0) + 1) end,
      case when not r.ok then v_now end,
      v_now, r.last_run_at)
    on conflict (check_id) do update
      set label = excluded.label,
          status = excluded.status,
          detail = excluded.detail,
          consecutive_failures = excluded.consecutive_failures,
          -- Kept until the "works again" email has gone out.
          failing_since = case
            when s.alert_count > 0 then coalesce(s.failing_since, excluded.failing_since)
            when excluded.consecutive_failures = 0 then null
            else coalesce(s.failing_since, v_now) end,
          last_checked_at = v_now,
          last_run_at = coalesce(excluded.last_run_at, s.last_run_at);
  end loop;

  -- 10. Checks whose subject no longer exists.
  delete from public.system_health_state s
   where (s.check_id like 'cron:%' and not exists (
            select 1 from cron.job j where j.active and 'cron:' || j.jobname = s.check_id))
      or (s.check_id like 'price_sync:%' and not exists (
            select 1 from public.mhc_price_sync_jobs() j where 'price_sync:' || j.provider_id = s.check_id))
      or (s.check_id like 'plugin:%' and not exists (
            select 1 from public.os_plugin_settings p where p.enabled and 'plugin:' || p.plugin_id = s.check_id))
      or (s.check_id like 'ai:%' and not exists (
            select 1 from jsonb_array_elements(v_results) e where e ->> 'check_id' = s.check_id))
      or ((s.check_id like 'site:%' or s.check_id like 'page:%') and not exists (
            select 1 from public.system_health_probes p where p.probe_id = s.check_id));

  -- 11. Email what changed. A new problem: down and not emailed yet.
  foreach v_type in array array['system_down', 'cron_failure'] loop
    select array_agg(s.check_id) as ids, count(*)::integer as n,
           array_agg(s.label order by s.label) as labels,
           array_agg(format('%s: %s', s.label, s.detail) order by s.label) as lines
      into v_new
    from public.system_health_state s
    where s.status = 'down' and s.alert_count = 0
      and (s.check_id like 'cron:%') = (v_type = 'cron_failure')
      -- Jobs often fail for one cause within half an hour. After an email about
      -- jobs, further ones wait and go out together.
      and (v_type <> 'cron_failure' or not exists (
            select 1 from private.alert_email_log e
            where e.kind = 'cron_failure' and e.last_sent_at > v_now - interval '1 hour'));

    -- Reminders: once a day for three days, then once a week. When one is due,
    -- the others of its kind that are nearly due go with it.
    select array_agg(s.check_id) as ids, count(*)::integer as n,
           array_agg(s.label order by s.label) as labels,
           array_agg(format('%s: still failing since %s. %s', s.label,
             to_char(s.failing_since at time zone 'Europe/London', 'DD/MM/YYYY HH24:MI'), s.detail) order by s.label) as lines
      into v_old
    from public.system_health_state s
    where s.status = 'down' and s.alert_count > 0
      and (s.check_id like 'cron:%') = (v_type = 'cron_failure')
      and s.check_id <> all (v_no_reminder)
      and s.last_alerted_at < v_now - case when s.alert_count < 4 then interval '12 hours' else interval '156 hours' end
      and exists (
        select 1 from public.system_health_state d
        where d.status = 'down' and d.alert_count > 0
          and (d.check_id like 'cron:%') = (v_type = 'cron_failure')
          and d.check_id <> all (v_no_reminder)
          and d.last_alerted_at < v_now - case when d.alert_count < 4 then interval '24 hours' else interval '7 days' end);

    if v_new.n + v_old.n > 0 then
      perform private.queue_alert_email(v_type,
        format('[MHC] %s: %s',
          case when v_new.n > 0
            then case v_type when 'cron_failure' then 'Scheduled job failed' else 'Down' end
            else case v_type when 'cron_failure' then 'Scheduled job still failing' else 'Still down' end end,
          private.short_list(case when v_new.n > 0 then v_new.labels else v_old.labels end)),
        coalesce(v_new.lines, '{}') || coalesce(v_old.lines, '{}'));
      update public.system_health_state s
         set last_alerted_at = v_now, alert_count = s.alert_count + 1
       where s.check_id = any (coalesce(v_new.ids, '{}') || coalesce(v_old.ids, '{}'));
      insert into private.alert_email_log (kind, last_sent_at) values (v_type, v_now)
      on conflict (kind) do update set last_sent_at = excluded.last_sent_at;
      v_alerted_down := v_alerted_down + v_new.n;
      v_reminded := v_reminded + v_old.n;
    end if;
  end loop;

  -- What works again: emailed about earlier, and ok now. Jobs wait for each
  -- other for up to an hour, as above.
  select array_agg(s.check_id) as ids, count(*)::integer as n,
         array_agg(s.label order by s.label) as labels,
         array_agg(format('%s works again. It had failed since %s.', s.label,
           to_char(s.failing_since at time zone 'Europe/London', 'DD/MM/YYYY HH24:MI')) order by s.label) as lines
    into v_up
  from public.system_health_state s
  where s.status = 'ok' and s.consecutive_failures = 0 and s.alert_count > 0;
  if v_up.n > 0 and (
    exists (select 1 from public.system_health_state s
            where s.check_id = any (v_up.ids) and s.check_id not like 'cron:%')
    or not exists (select 1 from private.alert_email_log e
                   where e.kind = 'system_recovered' and e.last_sent_at > v_now - interval '1 hour'))
  then
    perform private.queue_alert_email('system_recovered',
      '[MHC] Working again: ' || private.short_list(v_up.labels), v_up.lines);
    update public.system_health_state s
       set last_alerted_at = v_now, alert_count = 0, failing_since = null
     where s.check_id = any (v_up.ids);
    insert into private.alert_email_log (kind, last_sent_at) values ('system_recovered', v_now)
    on conflict (kind) do update set last_sent_at = excluded.last_sent_at;
    v_recovered := v_up.n;
  end if;

  return jsonb_build_object(
    'checked', (select count(*) from jsonb_array_elements(v_results) e
      where jsonb_typeof(e -> 'ok') = 'boolean'),
    'down', (select count(*) from public.system_health_state s where s.status = 'down'),
    'alerted_down', v_alerted_down,
    'reminded', v_reminded,
    'recovered', v_recovered
  );
end;
$function$;
revoke all on function public.system_health_check() from public, anon, authenticated;
grant execute on function public.system_health_check() to service_role;

-- 12. The health check cannot report that it has stopped itself. This job does,
-- once a day while it lasts. It used to read every failed run and email each.
create or replace function private.alert_failed_cron_runs()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_job constant text := 'system-health-check';
  v_good timestamptz;
  v_error text;
begin
  select max(d.start_time) filter (where d.status = 'succeeded'),
         (array_agg(d.return_message order by d.runid desc) filter (where d.status = 'failed'))[1]
    into v_good, v_error
  from cron.job_run_details d
  join cron.job j on j.jobid = d.jobid
  where j.jobname = c_job and j.active
    and d.runid > coalesce((select y.runid from cron.job_run_details y
                            where y.start_time <= now() - interval '26 hours'
                            order by y.runid desc limit 1), 0);

  if v_good > now() - interval '35 minutes' then
    delete from private.cron_failure_alert_log l where l.jobname = c_job;
    return 0;
  end if;
  if exists (select 1 from private.cron_failure_alert_log l
              where l.jobname = c_job and l.last_alerted_at > now() - interval '24 hours') then
    return 0;
  end if;

  perform private.queue_alert_email('cron_failure', '[MHC] The health check has stopped', array[
    format('The health check last finished %s. Until it runs again, no other failure is noticed or emailed.',
      coalesce('at ' || to_char(v_good at time zone 'Europe/London', 'DD/MM/YYYY HH24:MI'), 'more than a day ago')),
    coalesce('Its last error: ' || left(v_error, 400), 'It has not started. Check that the job system-health-check is switched on.')
  ]);
  insert into private.cron_failure_alert_log (jobname, last_alerted_at, failures_since_alert)
  values (c_job, now(), 0)
  on conflict (jobname) do update set last_alerted_at = excluded.last_alerted_at, failures_since_alert = 0;
  return 1;
end;
$$;
comment on table private.cron_failure_alert_state is
  'Not used since 20261229150200: public.system_health_check() reads every job itself.';
