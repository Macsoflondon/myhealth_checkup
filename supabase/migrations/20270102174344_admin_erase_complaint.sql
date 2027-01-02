-- An admin can erase one complaint.
--
-- Why: consumer_complaints keeps each complaint for 24 months. A person may
-- ask for theirs to be erased (UK GDPR, article 17). Crux Control had no way
-- to do it and the service role has no delete on the table, so it needed the
-- SQL editor.
--
-- What it adds: public.admin_erase_complaint(id, reason). It checks the admin
-- role and the two-step sign-in like the other admin functions, deletes that
-- one row and writes one row to admin_activity_log (the change log): the
-- complaint's id, the reason and the admin. The log row never holds the
-- complaint's words, reference, name or address, so a reason that holds a part
-- of the person's name (three letters or more), the address or the reference
-- is refused. There is no way to erase more
-- than one at a time. No grant on the table changes.
--
-- Live data: this file deletes nothing and changes no row. A row goes only when
-- a signed-in admin asks for that row.
--
-- Undo: drop function public.admin_erase_complaint(uuid, text);
-- Tests: scripts/sql-tests/run-email-forms.sh

create or replace function public.admin_erase_complaint(p_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid constant uuid := auth.uid();
  v_reason constant text := btrim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g'));
  -- Letters and digits only, so "Ann-Marie" and "ann marie" are the same name.
  v_words constant text := ' ' || btrim(lower(regexp_replace(v_reason, '[^[:alnum:]]+', ' ', 'g'))) || ' ';
  v_name text;
  v_email text;
  v_reference text;
begin
  if public.has_role(v_uid, 'admin') is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;
  if char_length(v_reason) not between 10 and 500 then
    raise exception 'Give a reason of 10 to 500 characters' using errcode = '22023';
  end if;

  select btrim(lower(regexp_replace(c.name, '[^[:alnum:]]+', ' ', 'g'))), lower(btrim(c.email)), lower(c.reference)
    into v_name, v_email, v_reference
  from public.consumer_complaints c
  where c.id = p_id
  for update;
  if not found then
    raise exception 'Complaint not found. It may have been erased already' using errcode = 'P0002';
  end if;
  if position(v_email in lower(v_reason)) > 0
     or position(v_reference in lower(v_reason)) > 0
     or exists (select 1 from regexp_split_to_table(v_name, ' ') part
                where char_length(part) >= 3 and position(' ' || part || ' ' in v_words) > 0) then
    raise exception 'The reason stays in the change log. Leave out the person''s name, email address and reference'
      using errcode = '22023';
  end if;

  delete from public.consumer_complaints c where c.id = p_id;

  insert into public.admin_activity_log
    (admin_user_id, action, resource_type, resource_id, resource_name, new_value, success)
  values (v_uid, 'complaint_erased', 'consumer_complaints', p_id::text, 'One complaint',
    jsonb_build_object('reason', v_reason), true);

  return jsonb_build_object('erased', true, 'id', p_id);
end;
$function$;

comment on function public.admin_erase_complaint(uuid, text) is
  'Erases one complaint for an admin with two-step sign-in and records the id and the reason, never the complaint, in admin_activity_log.';
revoke all on function public.admin_erase_complaint(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_erase_complaint(uuid, text) to authenticated;
