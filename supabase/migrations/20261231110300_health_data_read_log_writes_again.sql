-- The record of who read health data can be written again.
-- (Platform audit of 30/12/2026: DB-1.)
--
-- Why: log_data_access_with_reason() was created SECURITY DEFINER by migration
-- 20260703234819. Production lost that outside a migration, and
-- 20260927190000 recorded the weaker version. On 30/12/2026 pg_proc showed
-- prosecdef = false, search_path = public and the ACL
-- {=X/postgres,postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}.
-- The function ran as the caller, and no caller may insert into audit_logs
-- (policy "Audit logs cannot be inserted directly", WITH CHECK false), so
-- every call failed. audit_logs held no READ row. The only caller is the
-- fhir-export function, which ignored the failure.
--
-- After this the function runs as its owner again, with an empty search_path,
-- and only a signed-in user or a server function may call it. The body is the
-- live one, with one change: a server function has no signed-in user, so the
-- "authentication required" check now lets the service role through. fhir-export
-- reads a shared record for a recipient who has no account, and that read must
-- be recorded too. Such a row has no user_id: its record_id is the sharing grant.
-- The trigger audit_logs_set_user_id still sets user_id from the session, so a
-- caller cannot record a read under another user.
--
-- Live data: no row is changed. The personal health record is switched off,
-- so nothing calls the function today.
--
-- Undo (back to the state of 30/12/2026, in which every call fails):
--   alter function public.log_data_access_with_reason(text, uuid, text, text, text) security invoker;
--   alter function public.log_data_access_with_reason(text, uuid, text, text, text) set search_path = 'public';
--   grant execute on function public.log_data_access_with_reason(text, uuid, text, text, text) to public;

create or replace function public.log_data_access_with_reason(
  _table_name text,
  _record_id uuid,
  _reason_code text,
  _purpose text default null::text,
  _classification text default 'C2'::text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
DECLARE
  _id uuid;
BEGIN
  -- A signed-in user, or a server function acting for someone with no account.
  IF auth.uid() IS NULL AND coalesce(auth.jwt() ->> 'role', '') <> 'service_role' THEN
    RAISE EXCEPTION 'authentication required';
  END IF;
  IF _reason_code IS NULL OR length(btrim(_reason_code)) < 3 THEN
    RAISE EXCEPTION 'reason_code is required (>= 3 chars)';
  END IF;
  IF _classification NOT IN ('C0','C1','C2','C3','C4') THEN
    RAISE EXCEPTION 'invalid data_classification';
  END IF;
  INSERT INTO public.audit_logs (
    user_id, action, table_name, record_id,
    reason_code, purpose, data_classification
  ) VALUES (
    auth.uid(), 'READ', _table_name, _record_id,
    _reason_code, _purpose, _classification
  ) RETURNING id INTO _id;
  RETURN _id;
END;
$function$;

revoke execute on function public.log_data_access_with_reason(text, uuid, text, text, text) from public, anon;
grant execute on function public.log_data_access_with_reason(text, uuid, text, text, text) to authenticated, service_role;
