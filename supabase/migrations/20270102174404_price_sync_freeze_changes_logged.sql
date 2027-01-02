-- The database records every freeze and release of the price syncs.
--
-- Why: the page that set the freeze wrote the change log row itself, in a
-- second request (clinicalSafety.api.ts). A tab closed between the two left a
-- freeze with no row, and a freeze set or lifted any other way left none.
--
-- After this: a trigger on engine_freezes adds the row in the same
-- transaction, also when the row is deleted, with the signed-in admin (or nobody, for the service role and a
-- migration) and the reason. A change that neither freezes, releases nor
-- gives a new reason adds no row.
--   A release whose row cannot be written does not happen. A freeze does: it is
--   the emergency stop, and its own row keeps who set it, when and why.
--
-- The old pages write their own row too, so until the site is published a
-- freeze shows twice in the change log.
--
-- Live data on 01/01/2027: engine_freezes holds no row. None is changed.
--
-- Undo:
--   drop trigger engine_freezes_log_change on public.engine_freezes;
--   drop function private.log_freeze_change();
-- Tests: scripts/sql-tests/run-cc-operations.sh

create schema if not exists private;

create or replace function private.log_freeze_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_was boolean := tg_op <> 'INSERT' and old.active;
  v_is boolean := tg_op <> 'DELETE' and new.active;
  v_path text := case when tg_op = 'DELETE' then old.path else new.path end;
  v_reason text := case when tg_op = 'DELETE' then null
                        when new.active then new.reason else new.unfreeze_reason end;
begin
  if v_was = v_is and (not v_is or new.reason is not distinct from old.reason) then
    return null;
  end if;
  insert into public.admin_activity_log
    (admin_user_id, action, resource_type, resource_name, new_value, success)
  values (
    (select auth.uid()),
    case when v_is then 'emergency_freeze' else 'emergency_unfreeze' end,
    'clinical_safety',
    case when v_path = '*' then 'Price syncs' else v_path end,
    jsonb_build_object('reason', v_reason),
    true);
  return null;
exception when others then
  if not v_is then
    raise;
  end if;
  raise warning 'the freeze was set, but the change log was not written: %', sqlerrm;
  return null;
end;
$$;
revoke all on function private.log_freeze_change() from public, anon, authenticated, service_role;

drop trigger if exists engine_freezes_log_change on public.engine_freezes;
create trigger engine_freezes_log_change
  after insert or update or delete on public.engine_freezes
  for each row execute function private.log_freeze_change();
