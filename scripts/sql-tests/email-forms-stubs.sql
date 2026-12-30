-- The tables the complaints and newsletter migrations touch, on top of
-- supabase-stubs.sql. Used by run-email-forms.sh only. Columns match
-- production on 30 December 2026.
create table public.admin_activity_log (
  id uuid primary key default gen_random_uuid(), admin_user_id uuid,
  action text not null, resource_type text not null, resource_id text,
  resource_name text, old_value jsonb, new_value jsonb, ip_address text,
  user_agent text, session_id text, success boolean default true,
  error_message text, created_at timestamptz not null default now()
);
create table public.audit_retention_policy (
  source text primary key, retention_days integer not null check (retention_days > 0),
  time_column text not null default 'created_at', notes text,
  updated_at timestamptz not null default now()
);
insert into public.audit_retention_policy (source, retention_days, notes)
values ('admin_activity_log', 400, 'Admin console actions');

-- Definition as in production (pg_get_functiondef, 30 December 2026). It
-- belongs to the retention package: the suite only proves that it picks up
-- the row a migration here adds.
CREATE OR REPLACE FUNCTION public.apply_audit_retention()
 RETURNS TABLE(source text, rows_deleted integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  pol record;
  n integer;
BEGIN
  FOR pol IN SELECT * FROM public.audit_retention_policy LOOP
    -- ai_operation_logs is partitioned by year; skip row-level delete, handled by partition drops
    IF pol.source = 'ai_operation_logs' THEN
      CONTINUE;
    END IF;
    EXECUTE format(
      'DELETE FROM public.%I WHERE %I < now() - ($1 || '' days'')::interval',
      pol.source, pol.time_column
    ) USING pol.retention_days::text;
    GET DIAGNOSTICS n = ROW_COUNT;
    source := pol.source; rows_deleted := n; RETURN NEXT;
  END LOOP;
END;
$function$;
