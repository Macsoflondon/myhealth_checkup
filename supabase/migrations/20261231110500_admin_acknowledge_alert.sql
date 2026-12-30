-- An admin acknowledges or reopens an alert through one function, which
-- records it. A session can no longer change an alert any other way.
-- (Platform audit of 30/12/2026: cc-operations-11.)
--
-- Why: on 30/12/2026 the policy "Admins can acknowledge alerts" on
-- scraper_alerts was FOR UPDATE with has_role() alone, and authenticated held
-- UPDATE on every column. An admin session could rewrite an alert's message,
-- severity or counts, an acknowledged alert could not be reopened, and
-- neither change reached the change log. The table held 1,589 alerts, all
-- acknowledged.
--
-- After this:
--   - admin_acknowledge_alert(p_id, p_on) checks the admin role and two-step
--     sign-in, sets acknowledged, acknowledged_by and acknowledged_at (and
--     clears the last two when p_on is false), and adds one change log row
--     with the values before and after. It answers false, and writes
--     nothing, when the alert is already in the state asked for.
--   - The update policy is gone and the session's rights to insert, update,
--     delete and truncate are revoked, so the function is the only way.
--
-- What still works: the functions that raise and close alerts use the service
-- role, which this does not limit (scraper-health-check, scrape-and-verify,
-- audit-scrape-completeness, run-all-scrapers, apify-ingest,
-- apify-scrape-provider, _shared/scrape/broken-url-alerts.ts, soc-action).
-- Crux Control reads alerts under the unchanged policy "Admins can view
-- scraper alerts". The Acknowledge button of a page published before this
-- migration updates the table itself, so it answers "not acknowledged" until
-- the site is published again.
--
-- Live data: no row is changed.
--
-- Undo:
--   drop function public.admin_acknowledge_alert(uuid, boolean);
--   create policy "Admins can acknowledge alerts" on public.scraper_alerts for update to authenticated
--     using (has_role((select auth.uid()), 'admin'::app_role))
--     with check (has_role((select auth.uid()), 'admin'::app_role));
--   grant insert, update, delete, truncate on public.scraper_alerts to authenticated;

create or replace function public.admin_acknowledge_alert(p_id uuid, p_on boolean default true)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_alert public.scraper_alerts%rowtype;
  v_at timestamptz := now();
begin
  if public.has_role(v_uid, 'admin'::public.app_role) is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;
  if p_id is null or p_on is null then
    raise exception 'An alert and a state are required' using errcode = '22023';
  end if;

  -- Locked, so two admins pressing at once record one change.
  select * into v_alert from public.scraper_alerts a where a.id = p_id for update;
  if not found then
    raise exception 'This alert no longer exists' using errcode = '22023';
  end if;
  if v_alert.acknowledged = p_on then
    return false;
  end if;

  update public.scraper_alerts a
  set acknowledged = p_on,
      acknowledged_by = case when p_on then v_uid end,
      acknowledged_at = case when p_on then v_at end
  where a.id = p_id;

  insert into public.admin_activity_log
    (admin_user_id, action, resource_type, resource_id, resource_name, old_value, new_value, success)
  values (
    v_uid,
    case when p_on then 'alert_acknowledged' else 'alert_reopened' end,
    'scraper_alerts',
    p_id::text,
    v_alert.provider_id || ': ' || v_alert.alert_type,
    jsonb_build_object(
      'acknowledged', v_alert.acknowledged,
      'acknowledged_by', v_alert.acknowledged_by,
      'acknowledged_at', v_alert.acknowledged_at),
    jsonb_build_object(
      'acknowledged', p_on,
      'acknowledged_by', case when p_on then v_uid end,
      'acknowledged_at', case when p_on then v_at end),
    true);
  return true;
end;
$$;
comment on function public.admin_acknowledge_alert(uuid, boolean) is
  'Acknowledges an alert, or reopens it when p_on is false, and records the change. Admin role and two-step sign-in.';
revoke all on function public.admin_acknowledge_alert(uuid, boolean) from public, anon;
grant execute on function public.admin_acknowledge_alert(uuid, boolean) to authenticated;

drop policy if exists "Admins can acknowledge alerts" on public.scraper_alerts;
revoke insert, update, delete, truncate on public.scraper_alerts from authenticated, anon;
