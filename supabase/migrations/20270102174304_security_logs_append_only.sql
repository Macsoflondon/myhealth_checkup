-- The change log and the function log become append-only for a signed-in
-- session, and a security scan can only be marked as reviewed.
-- (Platform audit of 30/12/2026: cc-operations-2 and cc-security-7.)
--
-- Why: a log is only evidence if nobody can change it afterwards. On
-- 30/12/2026 production held, on both logs, one policy FOR ALL
-- (admin_admin_log, admin_edge_fn: USING has_role(auth.uid(), 'admin'), no
-- WITH CHECK), the grants DELETE, INSERT, SELECT, UPDATE, TRUNCATE for
-- authenticated, and no trigger. So an admin session could edit or delete any
-- row, and add a change log row that named another admin or nobody.
-- "Admins can acknowledge scan snapshots" let an admin session change every
-- column of a scan, findings included. No row had been changed: the table
-- statistics showed 0 updates and 0 deletes on the logs.
--
-- After this:
--   admin_activity_log   an admin with two-step sign-in reads it and adds rows.
--                        A row added by a signed-in session names that user,
--                        whatever the request sent. No session can edit,
--                        delete or truncate.
--   edge_function_logs   an admin with two-step sign-in reads it. No session
--                        can write to it.
--   security_scan_snapshots  an admin session can set acknowledged_at and
--                        acknowledged_by only, and acknowledged_by is that admin.
--
-- What still works, and why (every caller in src/ and supabase/functions/ was read):
--   - Server code writes with the service role, which keeps every grant and
--     is not subject to row level security: the function log
--     (_shared/invocation-log.ts), the change log rows of promotion, test
--     upload, biomarker apply, test alerts and the test mapper, and the scan
--     function. It has no signed-in user, so it keeps the admin it records.
--   - The browser and the MCP tools add change log rows with the admin's own
--     token and already send that admin's id (auditTrail.api.ts,
--     ClinicalSafetyDashboard.tsx, mcp/admin-guard.ts).
--   - admin_confirm_test_categories, admin_set_category_rule and
--     mcp_log_denied_tool_call are SECURITY DEFINER functions owned by
--     postgres and record auth.uid().
--   - Retention deletes run as postgres, the owner of both tables:
--     apply-audit-retention-weekly (apply_audit_retention(), 400 days for the
--     change log and 90 for the function log) and
--     cleanup-edge-function-logs-weekly (30 days), both through
--     run_logged_cleanup(). Neither table forces row level security on its owner.
--   - The Security diff page updates acknowledged_at and acknowledged_by only
--     (securityScans.api.ts).
--
-- Live data: no row is changed.
--
-- Undo:
--   drop trigger admin_activity_log_set_admin on public.admin_activity_log;
--   drop function public.admin_activity_log_set_admin();
--   drop policy admin_activity_log_admin_select on public.admin_activity_log;
--   drop policy admin_activity_log_admin_insert on public.admin_activity_log;
--   create policy admin_admin_log on public.admin_activity_log for all to authenticated
--     using (has_role((select auth.uid()), 'admin'::app_role));
--   grant update, delete, truncate on public.admin_activity_log to authenticated;
--   drop policy edge_function_logs_admin_select on public.edge_function_logs;
--   create policy admin_edge_fn on public.edge_function_logs for all to authenticated
--     using (has_role((select auth.uid()), 'admin'::app_role));
--   grant insert, update, delete, truncate on public.edge_function_logs to authenticated;
--   drop trigger security_scan_snapshots_set_reviewer on public.security_scan_snapshots;
--   drop function public.security_scan_snapshots_set_reviewer();
--   revoke update (acknowledged_at, acknowledged_by) on public.security_scan_snapshots from authenticated;
--   grant insert, update, delete, truncate on public.security_scan_snapshots to authenticated;

-- The change log ------------------------------------------------------------

create or replace function public.admin_activity_log_set_admin()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- A signed-in session's row names that user. The service role has no
  -- signed-in user and keeps the admin it was told to record.
  if (select auth.uid()) is not null then
    new.admin_user_id := (select auth.uid());
  end if;
  return new;
end;
$$;
revoke all on function public.admin_activity_log_set_admin() from public, anon, authenticated;

drop trigger if exists admin_activity_log_set_admin on public.admin_activity_log;
create trigger admin_activity_log_set_admin
  before insert on public.admin_activity_log
  for each row execute function public.admin_activity_log_set_admin();

drop policy if exists "admin_admin_log" on public.admin_activity_log;
drop policy if exists "admin_activity_log_admin_select" on public.admin_activity_log;
create policy "admin_activity_log_admin_select" on public.admin_activity_log
  for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
drop policy if exists "admin_activity_log_admin_insert" on public.admin_activity_log;
create policy "admin_activity_log_admin_insert" on public.admin_activity_log
  for insert to authenticated
  with check (
    (select public.has_role((select auth.uid()), 'admin'::public.app_role))
    and admin_user_id = (select auth.uid())
  );

revoke update, delete, truncate on public.admin_activity_log from authenticated, anon;

-- The function log ----------------------------------------------------------

drop policy if exists "admin_edge_fn" on public.edge_function_logs;
drop policy if exists "edge_function_logs_admin_select" on public.edge_function_logs;
create policy "edge_function_logs_admin_select" on public.edge_function_logs
  for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

revoke insert, update, delete, truncate on public.edge_function_logs from authenticated, anon;

-- Security scans ------------------------------------------------------------

create or replace function public.security_scan_snapshots_set_reviewer()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- A signed-in admin who marks a scan as reviewed is the reviewer.
  if (select auth.uid()) is not null then
    new.acknowledged_by :=
      case when new.acknowledged_at is null then null else (select auth.uid()) end;
  end if;
  return new;
end;
$$;
revoke all on function public.security_scan_snapshots_set_reviewer() from public, anon, authenticated;

drop trigger if exists security_scan_snapshots_set_reviewer on public.security_scan_snapshots;
create trigger security_scan_snapshots_set_reviewer
  before update on public.security_scan_snapshots
  for each row execute function public.security_scan_snapshots_set_reviewer();

revoke insert, update, delete, truncate on public.security_scan_snapshots from authenticated, anon;
grant update (acknowledged_at, acknowledged_by) on public.security_scan_snapshots to authenticated;
