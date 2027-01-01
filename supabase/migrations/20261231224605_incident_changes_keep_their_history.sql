-- A change an admin makes to a security incident and the line of its history
-- are written together.
--
-- Why: the page updated soc_incidents and then, in a second request, added the
-- line to soc_incident_events (socIncidents.api.ts). A tab closed between the
-- two, or a second request that failed, left no line, and only the browser's
-- console said so. Reopening empties the resolution, so the reason it was
-- reopened was then held nowhere. The page also changed the incident whatever
-- had happened to it since the list was read: pressing Acknowledge on one that
-- soc-cluster had closed a minute before opened it again.
--
-- After this: public.admin_change_incident() checks the admin role and the
-- two-step sign-in, checks that the change still fits the incident, and writes
-- both rows in one transaction.
--
-- What still works: the pages published before this update the table and add
-- the line themselves, under unchanged policies. soc-cluster and soc-action
-- write with the service role and keep their own lines.
--
-- Live data: no row is changed.
--
-- Undo: drop function public.admin_change_incident(uuid, text, text);
-- Tests: scripts/sql-tests/run-cc-security.sh

create or replace function public.admin_change_incident(p_id uuid, p_change text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_note text := btrim(coalesce(p_note, ''));
  v_status text;
  v_assignee uuid;
begin
  if public.has_role(v_uid, 'admin'::public.app_role) is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;
  if p_change is null
     or p_change not in ('acknowledged', 'assigned', 'unassigned', 'resolved', 'reopened') then
    raise exception 'This change is not known' using errcode = '22023';
  end if;
  if p_change in ('resolved', 'reopened') and length(v_note) < 3 then
    raise exception 'Say why, in at least 3 characters.' using errcode = '22023';
  end if;

  -- Locked, so soc-cluster or another admin cannot change it in between.
  select i.status, i.assignee_id into v_status, v_assignee
  from public.soc_incidents i where i.id = p_id for update;
  if not found then
    raise exception 'This incident no longer exists.' using errcode = '22023';
  end if;
  if not (case p_change
       when 'acknowledged' then v_status = 'open'
       when 'reopened' then v_status = 'resolved'
       else v_status in ('open', 'acknowledged')
     end) then
    raise exception 'Nothing changed: this incident is now %.', v_status using errcode = '22023';
  end if;
  -- A stale list must not take an incident over, or add a line for no change.
  if p_change = 'assigned' and v_assignee is not null then
    raise exception 'Nothing changed: this incident is already assigned.' using errcode = '22023';
  end if;
  if p_change = 'unassigned' and v_assignee is null then
    raise exception 'Nothing changed: nobody is assigned to this incident.' using errcode = '22023';
  end if;

  update public.soc_incidents i
  set status = case p_change
        when 'acknowledged' then 'acknowledged'
        when 'resolved' then 'resolved'
        when 'reopened' then 'open'
        else i.status end,
      acknowledged_at = case when p_change = 'acknowledged' then now() else i.acknowledged_at end,
      acknowledged_by = case when p_change = 'acknowledged' then v_uid else i.acknowledged_by end,
      assignee_id = case p_change when 'assigned' then v_uid when 'unassigned' then null else i.assignee_id end,
      resolved_at = case p_change when 'resolved' then now() when 'reopened' then null else i.resolved_at end,
      resolved_by = case p_change when 'resolved' then v_uid when 'reopened' then null else i.resolved_by end,
      resolution_note = case p_change when 'resolved' then v_note when 'reopened' then null else i.resolution_note end
  where i.id = p_id;

  insert into public.soc_incident_events (incident_id, actor_id, event_type, detail)
  values (p_id, v_uid, p_change,
    case p_change
      when 'assigned' then jsonb_build_object('assignee_id', v_uid)
      when 'resolved' then jsonb_build_object('note', v_note)
      when 'reopened' then jsonb_build_object('reason', v_note)
      else '{}'::jsonb end);
-- Only one incident of a cluster is active at a time (soc_incidents_active_cluster_uq).
exception when unique_violation then
  raise exception 'Nothing changed: a newer incident with the same cause is open. Work on that one.' using errcode = '22023';
end;
$$;
comment on function public.admin_change_incident(uuid, text, text) is
  'Acknowledges, assigns to the caller, unassigns, resolves or reopens a security incident and adds the line to its history. Admin role and two-step sign-in.';
revoke all on function public.admin_change_incident(uuid, text, text) from public, anon;
grant execute on function public.admin_change_incident(uuid, text, text) to authenticated;
