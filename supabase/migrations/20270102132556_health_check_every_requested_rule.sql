-- The health check: every fault the platform fixes of 31/12/2026 asked it to see.
--
-- What was wrong (cc-operations-9, cc-growth-8, and the requests of eight packages):
--  - A run of an old price function made a provider's prices look fresh.
--  - A plugin with no saved setting was never judged, a connection test counted as
--    a sync, and a plugin that lost its credential raised nothing.
--  - Nothing told the owner of: email that leaves from Resend's test address, a
--    complaint nobody was told about, a sitemap without its tests, a provider that
--    stays blocked, a freeze left on, a year with no partition, a page reader that
--    finds nothing, blog articles that cannot be read, or stored totals and
--    accreditation flags that left their rule.
--  - Nothing told the owner that a sync has kept facts it could not find on the
--    pages: such a run is "partial", which counted as a sign of life for good.
--  - The emails named a provider by its id ("sports-blood-tests" is EDGE).
--
-- New checks (detail and rule beside each one below):
--   sitemap, listing_age:<provider>, result_times:<provider>, price_sync_freeze,
--   catalogue_totals, accreditation_flags, yearly_partitions, email_sender,
--   complaints_unnotified.
-- Changed: price_sync:<provider>, plugin:<id>, os_plugins_sync, provider_blogs,
--   alert_delivery, and one email where two checks report one cause (v_held).
--
-- Production emails from this. A check with no evidence yet gives no verdict and
-- stores no row. Read on 31/12/2026, the first run says ok or nothing for every new
-- check but one: email_sender is down, because all recorded emails left from
-- onboarding@resend.dev. That is one email, with no reminder. The sitemap check
-- waits until the published site has sent its new header once.
--
-- A price sync that was incomplete on each of the last three days is down, and says
-- the newest run's own reason. result_times:<provider> also judges the pages read
-- for a doctor's review. Read on 31/12/2026: one incomplete run in three days, so
-- neither emails at the release.
--
-- Live data: no row changes here. The first run adds rows to system_health_state.
-- The live definition replaced here was the one of 20261229150200.
--
-- Undo: run the system_health_check() statement of 20261229150200 again, then:
--   delete from public.system_health_state where check_id in ('sitemap',
--     'price_sync_freeze', 'catalogue_totals', 'accreditation_flags',
--     'yearly_partitions', 'email_sender', 'complaints_unnotified')
--     or check_id like 'listing_age:%' or check_id like 'result_times:%';
--   delete from public.system_health_probes where probe_id = 'sitemap';
--   drop function if exists private.provider_in_words(text);
-- Tests: scripts/sql-tests/run-system-health.sh

-- The name a person knows a provider by, from the record the site shows, or its id
-- as words when it has none. The checks below are emailed to the owner.
create schema if not exists private;
create or replace function private.provider_in_words(p_provider text)
returns text
language sql
stable
security definer
set search_path = ''
as $words$
  select coalesce(
    (select m.provider_name from public.provider_metadata m
      where m.slug = p_provider and btrim(m.provider_name) <> '' limit 1),
    initcap(replace(p_provider, '-', ' ')));
$words$;
revoke all on function private.provider_in_words(text) from public, anon, authenticated;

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
  -- Counts the listed tests it was built from in the header x-mhc-sitemap-tests.
  v_sitemap constant text := 'https://myhealthcheckup.co.uk/sitemap.xml';
  v_ai_url constant text :=
    'https://clvuioagsgfadynuvodj.supabase.co/functions/v1/ai-human-context';
  v_agent constant jsonb := '{"User-Agent": "myhealthcheckup-health-check/1.0"}';
  -- One email and no reminders: routing may be the owner's own choice, a failed
  -- email cannot be emailed about, a provider may have closed its blog, and the
  -- sending address waits for the owner's DNS records. All four stay visible.
  v_no_reminder constant text[] := array['alert_routing', 'alert_delivery', 'provider_blogs', 'email_sender'];
  v_url text;
  v_id text;
  v_probe record;
  v_resp record;
  v_ok boolean;
  v_detail text;
  v_lovable boolean;
  v_tests text;
  v_listed integer;
  -- This run's verdicts: {check_id, label, ok, detail} and either threshold (the
  -- number of failed checks in a row before it counts as down) or counts and
  -- fails (decided by the source). ok is null when there is no verdict yet.
  v_results jsonb := '[]';
  v_more jsonb;
  -- Checks that are down for a cause another check has already named.
  v_held text[];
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
    v_tests := null;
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
      v_detail := case when not v_ok then 'The AI test finder ' || private.answer_in_words(v_resp.status_code)
        || coalesce(': ' || left(substring(v_resp.content from '"error"\s*:\s*"([^"\\]+)"'), 200), '.') end;
    else
      -- pg_net keeps a body only up to the first NUL, so a page is judged by its
      -- status and headers. x-mhc-degraded: the page loaded without its tests.
      v_lovable := coalesce(v_resp.content, '') ~* 'no published build'
        or coalesce(v_resp.headers ->> 'x-lovable-serve-error', v_resp.headers ->> 'X-Lovable-Serve-Error', '') <> '';
      if v_probe.probe_id = 'sitemap' then
        v_tests := coalesce(v_resp.headers ->> 'x-mhc-sitemap-tests', v_resp.headers ->> 'X-Mhc-Sitemap-Tests');
        select count(*) into v_listed from public.provider_tests t where t.is_active;
        v_ok := v_resp.status_code = 200 and not v_lovable
          and case when v_tests ~ '^\d{1,8}$' then v_tests::integer >= 0.9 * v_listed else false end;
      elsif v_probe.probe_id like 'page:%' then
        v_ok := v_resp.status_code = 200 and not v_lovable
          and coalesce(v_resp.headers ->> 'x-mhc-degraded', v_resp.headers ->> 'X-Mhc-Degraded', '') = '';
      else
        v_ok := v_resp.status_code between 200 and 399 and not v_lovable;
      end if;
      v_detail := case
        when v_ok then null
        when v_lovable then format('The %s did not load: Lovable reports no published build. Republish the project in Lovable.',
          case when v_probe.probe_id = 'sitemap' then 'sitemap' when v_probe.probe_id like 'page:%' then 'page' else 'host' end)
        when v_probe.probe_id = 'sitemap' then case
          when v_resp.status_code <> 200 then format('The sitemap %s.', private.answer_in_words(v_resp.status_code))
          when v_tests ~ '^\d{1,8}$' then format('The sitemap was built from %s tests, and %s are listed. Search engines may drop the pages it leaves out.', v_tests, v_listed)
          else 'The sitemap no longer says how many tests it was built from (x-mhc-sitemap-tests).' end
        when v_resp.status_code = 200
          then 'The page loaded, but its test catalogue failed to load (x-mhc-degraded), so it showed no tests.'
        else format('The %s %s.',
          case when v_probe.probe_id like 'page:%' then 'page' else 'host' end, private.answer_in_words(v_resp.status_code))
      end;
    end if;

    -- The site has carried that header only since a publish after 31/12/2026.
    -- Until it is seen once there is no verdict, so no row: the row is the
    -- memory that it was seen.
    if v_probe.probe_id = 'sitemap' and v_tests is null
       and not exists (select 1 from public.system_health_state s where s.check_id = 'sitemap') then
      v_ok := null;
    end if;

    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'check_id', v_probe.probe_id,
      'label', case when v_probe.probe_id = 'ai_engine' then 'AI test finder (ai-human-context)'
        when v_probe.probe_id = 'sitemap' then 'Sitemap'
        when v_probe.probe_id like 'page:%' then 'Public page ' || substr(v_probe.probe_id, 6)
        else 'Public site ' || substr(v_probe.probe_id, 6) end,
      'ok', v_ok, 'detail', v_detail, 'threshold', 2));
  end loop;

  -- 2. Request this run's probes, and forget those no longer listed.
  delete from public.system_health_probes p
   where p.probe_id not in ('ai_engine', 'sitemap')
     and p.probe_id <> all (select 'site:' || u from unnest(v_sites) u
                            union all select 'page:' || u from unnest(v_pages) u);
  -- A preview copy holds no service key. It must not call the live site, so it
  -- requests nothing. Only the name of the key is read here.
  if exists (select 1 from vault.secrets k where k.name = 'service_role_key') then
    for v_id, v_url in
      select 'site:' || u, u from unnest(v_sites) u
      union all select 'page:' || u, u from unnest(v_pages) u
      union all select 'sitemap', v_sitemap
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
  -- something in the last 13 hours. How each single run went is cron:<job>. Only
  -- a live sync counts, not an old price function or the picture sync. A run that
  -- read only part of its pages, or kept facts it no longer finds on them, is
  -- "partial". One is ordinary. One on each of the last three days is not: the
  -- kept facts grow old, and no withdrawn test of that provider is hidden.
  select coalesce(jsonb_agg(jsonb_build_object(
           'check_id', 'price_sync:' || p.provider_id,
           'label', 'Price sync: ' || private.provider_in_words(p.provider_id),
           'ok', s.last_good is not null and s.last_good > v_now - interval '13 hours' and s.partial_days < 3,
           'detail', case when s.last_good is null or s.last_good <= v_now - interval '13 hours'
             then format('No successful sync since %s.',
               coalesce(to_char(s.last_good at time zone 'Europe/London', 'DD/MM/YYYY HH24:MI'), 'records began'))
             when s.partial_days >= 3
             then format('A sync was incomplete on each of the last three days. The newest reason: %s. Until a full sync succeeds, tests the provider has withdrawn stay listed.',
               coalesce(rtrim(w.reason, '.'), 'none was recorded')) end,
           'threshold', 1) order by p.provider_id), '[]')
    into v_more
  from (select distinct j.provider_id from public.mhc_price_sync_jobs() j) p
  left join lateral (
    select max(q.started_at) as last_good,
           count(distinct ceil(extract(epoch from v_now - q.started_at) / 86400)) filter (
             where q.status = 'partial' and q.started_at > v_now - interval '3 days' and q.started_at < v_now) as partial_days
    from public.scrape_runs q
    where q.provider_id = p.provider_id and q.status in ('success', 'partial')
      and q.scraper_function like 'mhc-%' and q.scraper_function <> 'mhc-image-sync'
      and q.started_at > v_now - interval '30 days'
  ) s on true
  left join lateral (
    select left(private.sync_problem(q.errors), 300) as reason from public.scrape_runs q
    where q.provider_id = p.provider_id and q.status = 'partial'
      and q.scraper_function like 'mhc-%' and q.scraper_function <> 'mhc-image-sync'
    order by q.started_at desc limit 1
  ) w on s.partial_days >= 3;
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

  -- An admin's freeze stops every price sync.
  select jsonb_build_array(jsonb_build_object(
           'check_id', 'price_sync_freeze',
           'label', 'Price syncs (emergency freeze)',
           'ok', not public.price_syncs_frozen(),
           'detail', (select format('An admin froze the price syncs on %s. Prices are not updating. Release it in Crux Control, Clinical safety.',
                        to_char(f.created_at at time zone 'Europe/London', 'DD/MM/YYYY HH24:MI'))
                      from public.engine_freezes f where f.path = '*' and f.active),
           'threshold', 1))
    into v_more;
  v_results := v_results || v_more;

  -- A provider that stays blocked: its listed tests are no longer read, and the
  -- delisting job hides nothing without a whole good sync.
  select coalesce(jsonb_agg(jsonb_build_object(
           'check_id', 'listing_age:' || q.provider_id,
           'label', 'Age of listed tests: ' || private.provider_in_words(q.provider_id),
           'ok', q.old = 0,
           'detail', case when q.old > 0
             then format('%s of %s listed tests have not been checked for over five days. The oldest was last checked on %s. The provider may be refusing our price sync.',
               q.old, q.listed, to_char(q.oldest at time zone 'Europe/London', 'DD/MM/YYYY HH24:MI')) end,
           'threshold', 2)), '[]')
    into v_more
  from (
    select t.provider_id, count(*) as listed,
           min(coalesce(t.last_validated_at, t.scraped_at)) as oldest,
           count(*) filter (where coalesce(t.last_validated_at, t.scraped_at) < v_now - interval '5 days') as old
    from public.provider_tests t
    where t.is_active
    group by t.provider_id
  ) q;
  v_results := v_results || v_more;

  -- The page readers, for each provider that has one: result times, and for one
  -- shop whether a doctor reviews the results. Down when the last two runs that
  -- asked for more than five pages found none on any. No provider has both.
  select coalesce(jsonb_agg(jsonb_build_object(
           'check_id', 'result_times:' || q.provider_id,
           'label', format('%s read from pages: %s',
             case when q.reviews then 'Doctor reviews' else 'Result times' end, private.provider_in_words(q.provider_id)),
           'ok', case when q.found > 0 then true when q.runs = 2 then false end,
           'detail', format('The last two page reads for %s found no %s on %s pages. The page layout has probably changed. Nothing stored was removed.',
             private.provider_in_words(q.provider_id),
             case when q.reviews then 'word of a doctor''s review' else 'result time' end, q.pages),
           'threshold', 1)), '[]')
    into v_more
  from (
    select n.provider_id, bool_or(n.reviews) as reviews, count(*) as runs, sum(n.pages) as pages, sum(n.found) as found
    from (
      select s.provider_id, x.reviews, x.pages, x.found,
             row_number() over (partition by s.provider_id order by s.started_at desc) as k
      from public.scrape_runs s
      cross join lateral (
        select false as reviews,
               case when s.metadata #>> '{result_time_pages,pages_read}' ~ '^\d{1,6}$'
                 then (s.metadata #>> '{result_time_pages,pages_read}')::integer end as pages,
               case when s.metadata #>> '{result_time_pages,times_found}' ~ '^\d{1,6}$'
                 then (s.metadata #>> '{result_time_pages,times_found}')::integer end as found
        union all
        -- A page in a layout we do not know counts as unread here.
        select true,
               case when s.metadata #>> '{review_pages,pages_read}' ~ '^\d{1,6}$'
                     and s.metadata #>> '{review_pages,pages_unread}' ~ '^\d{1,6}$'
                 then (s.metadata #>> '{review_pages,pages_read}')::integer
                    + (s.metadata #>> '{review_pages,pages_unread}')::integer end,
               case when s.metadata #>> '{review_pages,reviews_found}' ~ '^\d{1,6}$'
                 then (s.metadata #>> '{review_pages,reviews_found}')::integer end
      ) x
      where s.started_at > v_now - interval '14 days' and s.scraper_function like 'mhc-%'
        and x.pages > 5 and x.found is not null
    ) n
    where n.k <= 2
    group by n.provider_id
  ) q;
  v_results := v_results || v_more;

  -- 5. AI OS hourly sync: a run that ended. A test, a skipped plugin or a sync
  -- still running is not one.
  select jsonb_build_array(jsonb_build_object(
           'check_id', 'os_plugins_sync',
           'label', 'AI OS hourly sync',
           'ok', coalesce(max(l.started_at) > v_now - interval '3 hours', false),
           'detail', case when coalesce(max(l.started_at), '-infinity') <= v_now - interval '3 hours'
             then format('No AI OS sync logged since %s.',
               coalesce(to_char(max(l.started_at) at time zone 'Europe/London', 'DD/MM/YYYY HH24:MI'), 'records began')) end,
           'threshold', 1))
    into v_more
  from public.os_plugin_sync_log l
  where l.status in ('ok', 'error') and l.trigger <> 'test';
  v_results := v_results || v_more;

  -- Its plugins: the ones turned on, and any that synced this week without a
  -- saved setting. Down when the newest sync was skipped (the plugin worked
  -- before and has lost its set-up) or when the last two did not work. A
  -- connection test is not a sync.
  select coalesce(jsonb_agg(x.item), '[]') into v_more
  from (
    select jsonb_build_object(
             'check_id', 'plugin:' || p.plugin_id,
             'label', 'AI OS plugin ' || p.plugin_id,
             'ok', not v.bad,
             'detail', case when v.bad then left(v.message, 500) end,
             'threshold', 1) as item
    from (
      select s.plugin_id from public.os_plugin_settings s where s.enabled
      union
      select g.plugin_id from public.os_plugin_sync_log g
      where g.trigger <> 'test' and g.started_at > v_now - interval '7 days'
        and not exists (select 1 from public.os_plugin_settings s
                        where s.plugin_id = g.plugin_id and not s.enabled)
    ) p
    cross join lateral (
      select bool_or(l.rn = 1 and l.status = 'skipped')
               or (count(*) = 2 and bool_and(l.status <> 'ok')) as bad,
             max(l.message) filter (where l.rn = 1) as message
      from (
        select g.status, g.message, row_number() over (order by g.started_at desc) as rn
        from public.os_plugin_sync_log g
        where g.plugin_id = p.plugin_id and g.trigger <> 'test'
          and g.status in ('ok', 'error', 'skipped')
        order by g.started_at desc limit 2
      ) l
    ) v
    where p.plugin_id <> 'site_status' and v.bad is not null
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

  -- Two facts the database writes on every test by itself: the total cost and the
  -- accreditation flags. A difference means that a trigger was switched off, or
  -- that a rule changed without a correction.
  select jsonb_build_array(
           jsonb_build_object(
             'check_id', 'catalogue_totals',
             'label', 'Stored total costs',
             'ok', q.totals = 0,
             'detail', case when q.totals > 0
               then format('%s tests hold a total cost that differs from the rule for it, so two pages can show two totals. A database change is the likely cause.', q.totals) end,
             'threshold', 2),
           jsonb_build_object(
             'check_id', 'accreditation_flags',
             'label', 'Accreditation shown on tests',
             'ok', q.flags = 0,
             'detail', case when q.flags > 0
               then format('%s tests show an accreditation that differs from the accreditation record. A database change is the likely cause.', q.flags) end,
             'threshold', 2))
    into v_more
  from (
    select count(*) filter (where t.total_expected_cost is distinct from private.provider_test_total_for(t)) as totals,
           count(*) filter (where (t.lab_ukas_accredited, t.lab_cqc_regulated, t.lab_iso15189) is distinct from
             (shown.ukas, shown.cqc, shown.iso)) as flags
    from public.provider_tests t
    join (select p.provider_id,
                 private.provider_accreditation_shown(p.provider_id, 'ukas') as ukas,
                 private.provider_accreditation_shown(p.provider_id, 'cqc') as cqc,
                 private.provider_accreditation_shown(p.provider_id, 'iso15189') as iso
          from (select distinct d.provider_id from public.provider_tests d) p) shown
      on shown.provider_id = t.provider_id
  ) q;
  v_results := v_results || v_more;

  -- Provider blogs, two faults. Quiet: the provider's own list has not been read
  -- for three days. Unread: it lists its articles, and none could be read for
  -- three days. A provider whose articles have never been read is judged from the
  -- first run of the daily job that keeps a log.
  select coalesce(jsonb_agg(jsonb_build_object(
           'check_id', 'provider_blogs',
           'label', 'Provider blogs',
           'ok', q.quiet is null and q.unread is null,
           'detail', nullif(concat_ws(' ',
             'Nothing new or old read from: ' || q.quiet || '.',
             'The articles are listed, but none could be read: ' || q.unread || '.'), ''),
           'threshold', 1)), '[]')
    into v_more
  from (
    select string_agg(format('%s (last read %s)', private.provider_in_words(b.provider_id), to_char(b.seen at time zone 'Europe/London', 'DD/MM/YYYY')),
             ', ' order by b.provider_id) filter (where b.quiet) as quiet,
           string_agg(format('%s (%s)', private.provider_in_words(b.provider_id),
             coalesce('last read ' || to_char(b.article_read at time zone 'Europe/London', 'DD/MM/YYYY'), 'never read')),
             ', ' order by b.provider_id) filter (where not b.quiet
               and coalesce(b.article_read, b.first_run) < v_now - interval '3 days') as unread
    from (select g.provider_id, max(g.last_seen_at) as seen, max(g.article_read_at) as article_read,
                 max(g.last_seen_at) < v_now - interval '3 days' as quiet,
                 (select min(l.created_at) from public.edge_function_logs l
                   where l.function_name = 'blog-aggregate' and l.triggered_by = 'cron'
                     and l.status = 'success') as first_run
            from public.provider_blog_posts g group by g.provider_id) b
    having count(*) > 0
  ) q;
  v_results := v_results || v_more;

  -- The tables split by year need a partition for the year to come.
  select jsonb_build_array(jsonb_build_object(
           'check_id', 'yearly_partitions',
           'label', 'Yearly partitions',
           'ok', g.gap = '', 'detail', nullif(g.gap, ''), 'threshold', 1))
    into v_more
  from (select private.yearly_partition_gap(v_now) as gap) g;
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
      -- A recovery token's email is a record of its own, not of the alert.
      and not exists (select 1 from public.alert_deliveries d
                      where d.created_at >= h.handed and d.alert_type <> 'admin_recovery')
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

  -- Resend's test address means that the real domain was refused.
  select coalesce(jsonb_agg(jsonb_build_object(
           'check_id', 'email_sender',
           'label', 'Email sending address',
           'ok', d.sender not ilike '%onboarding@resend.dev%',
           'detail', case when d.sender ilike '%onboarding@resend.dev%' then format(
             'The email of %s left from Resend''s test address, so myhealthcheckup.co.uk is not verified in Resend. Until it is, email reaches only the address that owns the Resend account: complaint acknowledgements, newsletter confirmations and recovery tokens for other admins are refused. Add the DNS records Resend lists for the domain, press Verify, then send a test alert from Alert routing.',
             to_char(d.created_at at time zone 'Europe/London', 'DD/MM/YYYY HH24:MI')) end,
           'threshold', 1)), '[]')
    into v_more
  from (select a.sender, a.created_at from public.alert_deliveries a
         where a.sender is not null order by a.created_at desc limit 1) d;
  v_results := v_results || v_more;

  -- A complaint whose email to the support mailbox did not go, and that no admin
  -- has opened. No name, address or message here.
  select jsonb_build_array(jsonb_build_object(
           'check_id', 'complaints_unnotified',
           'label', 'Complaints nobody was told about',
           'ok', count(*) = 0,
           'detail', case when count(*) > 0 then format(
             '%s complaint%s reached neither the support mailbox nor an admin. The oldest came in on %s. Read them in Crux Control, Complaints.',
             count(*), case when count(*) = 1 then '' else 's' end,
             to_char(min(c.created_at) at time zone 'Europe/London', 'DD/MM/YYYY HH24:MI')) end,
           'threshold', 1))
    into v_more
  from public.consumer_complaints c
  where c.notified_at is null and c.first_seen_at is null
    and c.created_at < v_now - interval '15 minutes';
  v_results := v_results || v_more;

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
      or ((s.check_id like 'plugin:%' or s.check_id like 'ai:%'
           or s.check_id like 'listing_age:%' or s.check_id like 'result_times:%') and not exists (
            select 1 from jsonb_array_elements(v_results) e where e ->> 'check_id' = s.check_id))
      or ((s.check_id like 'site:%' or s.check_id like 'page:%') and not exists (
            select 1 from public.system_health_probes p where p.probe_id = s.check_id));

  -- 11. One cause, one email. These rows show as down and are not emailed:
  --  - a job whose sync was stopped by a freeze: price_sync_freeze says it. Also
  --    after the release, until the job has run again.
  --  - prices and listed tests that aged during a freeze, and for seven hours
  --    after it, in which every sync runs once.
  --  - the hourly AI OS job, when it ran and says that a plugin failed: the
  --    plugin's own row says which and why. Also once an admin has synced it by
  --    hand, until the next hourly run.
  select coalesce(array_agg(s.check_id), '{}') into v_held
  from public.system_health_state s
  where s.status = 'down' and (
    (s.check_id like 'cron:%' and s.detail like '%was stopped by the freeze on price syncs%')
    or ((s.check_id like 'price_sync:%' or s.check_id like 'listing_age:%')
        and exists (select 1 from public.engine_freezes f
                    where f.path = '*' and (f.active or f.unfrozen_at > v_now - interval '7 hours')))
    or (s.check_id = 'cron:os-plugins-sync' and s.detail like '%did not do its work: The hourly sync is not complete.%'
        and (exists (select 1 from public.system_health_state d
                     where d.check_id like 'plugin:%' and d.status = 'down')
             or exists (select 1 from public.os_plugin_sync_log g
                        where g.trigger = 'manual' and g.status = 'ok' and g.started_at > s.last_run_at))));

  -- Email what changed. A new problem: down and not emailed yet.
  foreach v_type in array array['system_down', 'cron_failure'] loop
    select array_agg(s.check_id) as ids, count(*)::integer as n,
           array_agg(s.label order by s.label) as labels,
           array_agg(format('%s: %s', s.label, s.detail) order by s.label) as lines
      into v_new
    from public.system_health_state s
    where s.status = 'down' and s.alert_count = 0
      and s.check_id <> all (v_held)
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
      and s.check_id <> all (v_no_reminder || v_held)
      and s.last_alerted_at < v_now - case when s.alert_count < 4 then interval '12 hours' else interval '156 hours' end
      and exists (
        select 1 from public.system_health_state d
        where d.status = 'down' and d.alert_count > 0
          and (d.check_id like 'cron:%') = (v_type = 'cron_failure')
          and d.check_id <> all (v_no_reminder || v_held)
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
