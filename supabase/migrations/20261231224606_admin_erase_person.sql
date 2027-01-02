-- An admin can find and erase everything kept under one person's address.
--
-- Why: a person may ask for what we hold about them to be erased (UK GDPR,
-- article 17). Only one complaint at a time could be erased. A newsletter
-- address, a landing page sign-up, the steps of a test finder visit and a
-- member's account had no way out but the SQL editor.
--
-- What it adds, both for an admin with two-step sign-in:
--   admin_person_data(email, session)           counts what is held, changes
--                                               nothing but the change log
--   admin_erase_person(email, session, reason)  erases it in one transaction
-- The work is in private.person_data(), which no role may call. Each table is
-- one line in its list, so the count and the erasure cannot disagree.
--
-- What a row is found by:
--   * the email address, in the tables that hold one;
--   * the member account with that address: its rows in tables that do not
--     leave with the account, then the account itself, which takes every table
--     that names it with "on delete cascade";
--   * an account with that address that is gone already. Its id is read from
--     the sign-in service's log, so its rows, files and profile copies go too;
--   * the session id a browser keeps for the test finder (mhc_session_id),
--     when the person gives it. No other key links such a row to anyone.
-- A commission row is unlinked and kept: it is a record of money, and says
-- nothing about the person once its ids are gone. An uploaded file is queued
-- for the hourly record-purge job, because only the Storage API removes one.
--
-- An account with any role above member is never touched here: the answer says
-- "staff". The account is locked before its role is read, so a role given at
-- the same moment is seen or refused, and a second admin finds nothing left.
-- src/lib/ci/__tests__/personal-data-stores.test.ts fails when a new
-- table holds such a column and neither this list nor its register names it.
--
-- The change log keeps the counts, the reason and the admin. It never holds
-- the address or the session id, so a reason with an address, or with the
-- person's name as we hold it, is refused.
--
-- LIVE DATA: this file deletes nothing and changes no row. On 01/01/2027
-- landing_signups held 1 row and funnel_events 339, none tied to an account.
--
-- Undo:
--   drop function public.admin_erase_person(text, text, text);
--   drop function public.admin_person_data(text, text);
--   drop function private.person_data(text, text, boolean);
-- Tests: scripts/sql-tests/run-erase-person.sh

create or replace function private.person_data(p_email text, p_session text, p_erase boolean)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_email constant text := nullif(lower(btrim(p_email)), '');
  v_session constant text := nullif(btrim(p_session), '');
  v_accounts uuid[] := '{}';
  -- The same accounts as text, and the ones with this address that are gone.
  v_ids text[] := '{}';
  v_log uuid[] := '{}';
  v_staff boolean := false;
  v_held jsonb := '{}'::jsonb;
  v_where text;
  v_rows bigint;
  v_account uuid;
  v_files bigint := 0;
  s record;
begin
  if v_email is null and v_session is null then
    raise exception 'Give an email address or a session id' using errcode = '22023';
  end if;
  if v_email is not null and (char_length(v_email) > 254
     or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$') then
    raise exception 'Give one whole email address' using errcode = '22023';
  end if;
  if v_session is not null and v_session !~ '^[A-Za-z0-9_-]{16,128}$' then
    raise exception 'A session id is 16 to 128 letters, numbers and hyphens' using errcode = '22023';
  end if;

  if p_erase then
    perform 1 from auth.users u where lower(u.email) = v_email order by u.id for update;
  end if;
  select coalesce(array_agg(u.id), '{}') into v_accounts
  from auth.users u where lower(u.email) = v_email;
  if exists (select 1 from public.user_roles r
             where r.user_id = any (v_accounts) and r.role::text <> 'user') then
    v_staff := true;
    v_accounts := '{}';
  else
    -- The sign-in service's log names an account by id and address, and stays
    -- when the account goes. An account that exists under another address now,
    -- and every line about an administrator, is left alone.
    select v_accounts::text[] || coalesce(array_agg(distinct g.id), '{}') into v_ids
    from (select e.payload ->> 'actor_id' from auth.audit_log_entries e
          where lower(e.payload ->> 'actor_username') = v_email
          union
          select e.payload -> 'traits' ->> 'user_id' from auth.audit_log_entries e
          where lower(e.payload -> 'traits' ->> 'user_email') = v_email) g (id)
    where g.id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      and g.id <> '00000000-0000-0000-0000-000000000000'
      and not exists (select 1 from auth.users u where u.id::text = g.id);
    select coalesce(array_agg(e.id), '{}') into v_log
    from auth.audit_log_entries e
    where (e.payload ->> 'actor_id' = any (v_ids)
        or e.payload -> 'traits' ->> 'user_id' = any (v_ids)
        or lower(e.payload ->> 'actor_username') = v_email
        or lower(e.payload -> 'traits' ->> 'user_email') = v_email)
      and not exists (select 1 from public.user_roles r
                      where r.role::text <> 'user' and r.user_id::text = coalesce(
                        e.payload -> 'traits' ->> 'user_id', e.payload ->> 'actor_id'));
  end if;

  for s in
    select * from (values
      -- table, email column, account column, session columns, erase or unlink
      ('consumer_complaints', 'email', null, '{}'::text[], 'erase'),
      ('newsletter_subscribers', 'email', null, '{}', 'erase'),
      ('landing_signups', 'email', null, '{}', 'erase'),
      ('data_sharing_grants', 'recipient_email', 'user_id', '{}', 'erase'),
      ('funnel_events', null, 'user_id', '{session_id,anonymous_id}', 'erase'),
      ('user_events', null, 'user_id', '{session_id,anonymous_id}', 'erase'),
      ('user_sessions', null, 'user_id', '{session_id,anonymous_id}', 'erase'),
      ('ai_operation_logs', null, 'user_id', '{session_id}', 'erase'),
      ('recommendation_history', null, 'user_id', '{}', 'erase'),
      ('orders', null, 'user_id', '{}', 'erase'),
      ('fhir_export_jobs', null, 'user_id', '{}', 'erase'),
      ('organisation_members', null, 'user_id', '{}', 'erase'),
      ('notification_events', null, 'user_id', '{}', 'erase'),
      ('notification_channel_preferences', null, 'user_id', '{}', 'erase'),
      ('revenue_events', null, 'user_id', '{session_id,anonymous_id}', 'unlink')
    ) as t (store, email_column, account_column, session_columns, action)
  loop
    v_where := concat_ws(' or ',
      case when s.email_column is not null then format('lower(btrim(%I)) = $1', s.email_column) end,
      case when s.account_column is not null then format('%I::text = any ($2)', s.account_column) end,
      (select string_agg(format('%I = $3', c), ' or ') from unnest(s.session_columns) c));
    if not p_erase then
      execute format('select count(*) from public.%I where %s', s.store, v_where)
        into v_rows using v_email, v_ids, v_session;
    elsif s.action = 'unlink' then
      execute format('update public.%I set user_id = null, session_id = null, anonymous_id = null where %s',
                     s.store, v_where) using v_email, v_ids, v_session;
      get diagnostics v_rows = row_count;
    else
      execute format('delete from public.%I where %s', s.store, v_where)
        using v_email, v_ids, v_session;
      get diagnostics v_rows = row_count;
    end if;
    if v_rows > 0 then
      v_held := v_held || jsonb_build_object(s.store, v_rows);
    end if;
  end loop;

  -- The audit trail copied a whole profile, an uploaded result or a health
  -- entry when it was made or changed. The row stays as the record that it
  -- happened, without the copy, whatever table it came from.
  select count(*) into v_rows from public.audit_logs a
  where a.new_data ->> 'user_id' = any (v_ids) or a.new_data ->> 'target_user_id' = any (v_ids)
     or a.old_data ->> 'user_id' = any (v_ids) or a.old_data ->> 'target_user_id' = any (v_ids);
  if v_rows > 0 then
    v_held := v_held || jsonb_build_object('audit_logs', v_rows);
  end if;
  if cardinality(v_log) > 0 then
    v_held := v_held || jsonb_build_object('sign_in_log', cardinality(v_log));
  end if;

  if p_erase then
    foreach v_account in array v_ids::uuid[] loop
      perform private.record_queue_all(v_account, 'erasure_request');
      insert into private.record_purge_queue (user_id, storage_bucket, storage_path, reason)
      select v_account, o.bucket_id, o.name, 'erasure_request'
      from storage.objects o
      where o.bucket_id = 'test-results'
        and (o.owner_id = v_account::text or split_part(o.name, '/', 1) = v_account::text)
        and not exists (select 1 from private.record_purge_queue q
                        where q.storage_path = o.name and q.completed_at is null);
      -- Takes the sign-in sessions and every table that cascades with it.
      delete from auth.users u where u.id = v_account;
      -- Files that are still there until the hourly job has run.
      v_files := v_files + (select count(*) from private.record_purge_queue q
        where q.user_id = v_account and q.storage_path is not null and q.completed_at is null);
    end loop;
    delete from auth.audit_log_entries e where e.id = any (v_log);
    -- After the account: nothing may copy a row again on its way out.
    update public.audit_logs a set new_data = null, old_data = null
    where a.new_data ->> 'user_id' = any (v_ids) or a.new_data ->> 'target_user_id' = any (v_ids)
       or a.old_data ->> 'user_id' = any (v_ids) or a.old_data ->> 'target_user_id' = any (v_ids);
  end if;

  return jsonb_build_object(
    'held', v_held,
    'account', case when v_staff then 'staff'
                    when cardinality(v_accounts) > 0 then 'member' else 'none' end,
    'alert_recipient', exists (select 1 from public.security_alert_recipients r
                               where lower(btrim(r.email)) = v_email))
    -- Named only when there are some, so "erased" is never said of a file that is still kept.
    || case when v_files > 0 then jsonb_build_object('files_waiting', v_files) else '{}'::jsonb end;
end;
$function$;

create or replace function public.admin_person_data(p_email text default null, p_session text default null)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid constant uuid := auth.uid();
  v_found jsonb;
begin
  if public.has_role(v_uid, 'admin') is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;
  v_found := private.person_data(p_email, p_session, false);
  insert into public.admin_activity_log
    (admin_user_id, action, resource_type, resource_name, new_value, success)
  values (v_uid, 'person_data_looked_up', 'personal_data', 'One person',
    jsonb_build_object('held', v_found -> 'held', 'account', v_found -> 'account'), true);
  return v_found;
end;
$function$;

create or replace function public.admin_erase_person(p_email text, p_session text, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid constant uuid := auth.uid();
  v_reason constant text := btrim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g'));
  v_words constant text := ' ' || btrim(lower(regexp_replace(v_reason, '[^[:alnum:]]+', ' ', 'g'))) || ' ';
  v_email constant text := nullif(lower(btrim(p_email)), '');
  v_known text;
  v_done jsonb;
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

  -- What we hold of the person's name, and the address before its "@".
  select concat_ws(' ', split_part(v_email, '@', 1),
      (select string_agg(c.name || ' ' || c.reference, ' ') from public.consumer_complaints c where lower(btrim(c.email)) = v_email),
      (select string_agg(l.first_name, ' ') from public.landing_signups l where lower(btrim(l.email)) = v_email),
      (select string_agg(concat_ws(' ', u.raw_user_meta_data ->> 'first_name', u.raw_user_meta_data ->> 'last_name',
                                   u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'), ' ')
       from auth.users u where lower(u.email) = v_email))
    into v_known;
  if position('@' in v_reason) > 0
     or (nullif(btrim(p_session), '') is not null and position(lower(btrim(p_session)) in lower(v_reason)) > 0)
     or exists (select 1 from regexp_split_to_table(lower(regexp_replace(v_known, '[^[:alnum:]]+', ' ', 'g')), ' ') part
                where char_length(part) >= 3 and position(' ' || part || ' ' in v_words) > 0) then
    raise exception 'The reason stays in the change log. Leave out the person''s name, email address and reference'
      using errcode = '22023';
  end if;

  v_done := private.person_data(p_email, p_session, true);
  if v_done -> 'held' = '{}'::jsonb and v_done ->> 'account' <> 'member' then
    raise exception 'Nothing to erase was found. It may have been erased already' using errcode = 'P0002';
  end if;
  insert into public.admin_activity_log
    (admin_user_id, action, resource_type, resource_name, new_value, success)
  values (v_uid, 'person_data_erased', 'personal_data', 'One person',
    jsonb_build_object('reason', v_reason, 'held', v_done -> 'held', 'account', v_done -> 'account')
      || case when v_done ? 'files_waiting' then jsonb_build_object('files_waiting', v_done -> 'files_waiting')
              else '{}'::jsonb end, true);
  return v_done;
end;
$function$;

comment on function private.person_data(text, text, boolean) is
  'Counts, or erases, every row kept under one email address, its member account, or one browser session id. Called by admin_person_data() and admin_erase_person() only.';
comment on function public.admin_person_data(text, text) is
  'What is held under one email address or session id, as counts, for an admin with two-step sign-in. The change log keeps the counts, never the address.';
comment on function public.admin_erase_person(text, text, text) is
  'Erases everything held under one email address or session id, a member account included, for an admin with two-step sign-in. The change log keeps the counts and the reason, never the address.';

revoke all on function private.person_data(text, text, boolean) from public, anon, authenticated, service_role;
revoke all on function public.admin_person_data(text, text) from public, anon, authenticated, service_role;
revoke all on function public.admin_erase_person(text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_person_data(text, text) to authenticated;
grant execute on function public.admin_erase_person(text, text, text) to authenticated;
