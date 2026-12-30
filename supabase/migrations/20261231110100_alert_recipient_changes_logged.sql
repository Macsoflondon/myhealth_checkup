-- The database records every change to the alert recipients.
-- (Platform audit of 30/12/2026: cc-security-6.)
--
-- Why: security_alert_recipients decides who hears about incidents. The
-- browser wrote a change and then, in a second request, a change log row
-- (alertRecipients.api.ts). A change made any other way, or one whose log
-- request failed, left no trace. On 30/12/2026 the table held one trigger,
-- security_alert_recipients_set_updated_at, and no audit trigger.
--
-- After this: every insert, update and delete on security_alert_recipients
-- adds one row to admin_activity_log in the same transaction, with the old
-- and new values and the signed-in admin (or nobody, for the service role
-- and a migration). If that row cannot be written the change does not happen.
-- The browser stops writing its own row for a change that worked, so each
-- change appears once.
--
-- What still works: the Alert routing page writes with the admin's own token
-- under the unchanged policy "Admins manage alert recipients". The function
-- below runs as its owner, so it does not need the admin to hold a right on
-- the change log. security-alert-notify and the test alert only read the table.
--
-- Live data: no row is changed. Each later change adds a change log row.
--
-- Undo:
--   drop trigger security_alert_recipients_log_change on public.security_alert_recipients;
--   drop function public.log_alert_recipient_change();

create or replace function public.log_alert_recipient_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.admin_activity_log
    (admin_user_id, action, resource_type, resource_id, resource_name, old_value, new_value, success)
  values (
    (select auth.uid()),
    'alert_recipient_' || lower(tg_op),
    'security_alert_recipients',
    coalesce(new.id, old.id)::text,
    coalesce(new.email, old.email),
    case when tg_op = 'INSERT' then null else to_jsonb(old) end,
    case when tg_op = 'DELETE' then null else to_jsonb(new) end,
    true);
  return coalesce(new, old);
end;
$$;
revoke all on function public.log_alert_recipient_change() from public, anon, authenticated;

drop trigger if exists security_alert_recipients_log_change on public.security_alert_recipients;
create trigger security_alert_recipients_log_change
  after insert or update or delete on public.security_alert_recipients
  for each row execute function public.log_alert_recipient_change();
