-- A deleted profile leaves an audit row that names it, and an account that
-- created a health insight can be deleted.
-- (Platform audit of 30/12/2026: cc-security-26 and the smaller points under DB-14.)
--
-- 1. log_data_access() runs after insert, update and delete on user_profiles.
--    It read NEW each time, and on a delete NEW is empty, so the audit row said
--    that a profile was deleted and not which. It now records the id of the
--    deleted row. It does not copy the profile: that would keep the data the
--    person asked to have deleted. Inserts and updates are recorded as before.
-- 2. health_insights.created_by pointed at auth.users with no delete rule, so
--    deleting an account that had created an insight for another person would
--    have failed. The insight now stays and loses the reference. The table
--    belongs to the personal health record, which is switched off.
--
-- LIVE DATA, 31/12/2026: health_insights is empty. No row changes.
--
-- Undo: put back log_data_access() from
--   20251001214242 (its search_path has been empty since), and
--   alter table public.health_insights drop constraint health_insights_created_by_fkey,
--     add constraint health_insights_created_by_fkey foreign key (created_by) references auth.users(id);

create or replace function public.log_data_access()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if tg_op = 'DELETE' then
    insert into public.audit_logs (user_id, action, table_name, record_id)
    values (auth.uid(), tg_op, tg_table_name, old.id);
    return old;
  end if;
  insert into public.audit_logs (user_id, action, table_name, record_id, new_data)
  values (auth.uid(), tg_op, tg_table_name, new.id, to_jsonb(new));
  return new;
end;
$function$;

alter table public.health_insights drop constraint if exists health_insights_created_by_fkey;
alter table public.health_insights
  add constraint health_insights_created_by_fkey
  foreign key (created_by) references auth.users(id) on delete set null;
