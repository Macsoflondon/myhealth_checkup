-- Plugin changes and conversion imports leave a row in the Change log.
--
-- Before: turning a plugin off, changing its settings and importing a revenue
-- file left no record beyond the last updated_by. The Change log page reads
-- admin_activity_log and says it holds every admin action.
--
-- Now a trigger writes one row for each real change to os_plugin_settings, one
-- row for each statement that adds, changes or deletes conversions (counts per
-- provider, no reference or amount), and os_set_plugin_secret adds a row there
-- beside its audit_logs row. A save that changes nothing writes nothing.
--
-- Live data on 30/12/2026: 2 rows in os_plugin_settings, 0 in
-- affiliate_conversions. This migration changes no row.
--
-- Undo: drop trigger os_plugin_settings_log on public.os_plugin_settings;
-- drop the three affiliate_conversions_log_* triggers; drop
-- private.log_plugin_settings_change() and private.log_conversion_change();
-- put back os_set_plugin_secret from 20261009160000_ai_os_dashboard.sql.

create schema if not exists private;

create or replace function private.log_plugin_settings_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
begin
  if tg_op = 'UPDATE' then
    if new.enabled is not distinct from old.enabled
       and new.config is not distinct from old.config then
      return null;
    end if;
    v_old := jsonb_build_object('enabled', old.enabled, 'config', old.config);
  end if;
  insert into public.admin_activity_log
    (admin_user_id, action, resource_type, resource_id, resource_name, old_value, new_value)
  values (
    auth.uid(),
    case
      when tg_op = 'UPDATE' and old.enabled and not new.enabled then 'os_plugin_turned_off'
      when tg_op = 'UPDATE' and new.enabled and not old.enabled then 'os_plugin_turned_on'
      when tg_op = 'INSERT' and not new.enabled then 'os_plugin_turned_off'
      else 'os_plugin_settings_saved'
    end,
    'os_plugin', new.plugin_id, new.plugin_id, v_old,
    jsonb_build_object('enabled', new.enabled, 'config', new.config)
  );
  return null;
end;
$$;
revoke all on function private.log_plugin_settings_change() from public, anon, authenticated, service_role;

drop trigger if exists os_plugin_settings_log on public.os_plugin_settings;
create trigger os_plugin_settings_log
  after insert or update on public.os_plugin_settings
  for each row execute function private.log_plugin_settings_change();

-- An import is one statement that adds some rows and updates others, so it
-- gives one "added" row and one "updated" row. Deleting old clicks empties
-- click_id on their conversions: that is housekeeping and is not logged.
create or replace function private.log_conversion_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_counts jsonb;
  v_rows bigint;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(x.provider_id, x.n), sum(x.n) into v_counts, v_rows
    from (
      select n.provider_id, count(*) as n
      from new_rows n join old_rows o on o.id = n.id
      where (to_jsonb(n) - 'click_id') is distinct from (to_jsonb(o) - 'click_id')
         or (n.click_id is not null and n.click_id is distinct from o.click_id)
      group by n.provider_id
    ) x;
  elsif tg_op = 'INSERT' then
    select jsonb_object_agg(x.provider_id, x.n), sum(x.n) into v_counts, v_rows
    from (select provider_id, count(*) as n from new_rows group by provider_id) x;
  else
    select jsonb_object_agg(x.provider_id, x.n), sum(x.n) into v_counts, v_rows
    from (select provider_id, count(*) as n from old_rows group by provider_id) x;
  end if;
  if coalesce(v_rows, 0) = 0 then
    return null;
  end if;
  insert into public.admin_activity_log
    (admin_user_id, action, resource_type, resource_name, new_value)
  values (
    auth.uid(),
    case tg_op when 'INSERT' then 'conversions_added'
               when 'UPDATE' then 'conversions_updated'
               else 'conversions_deleted' end,
    'affiliate_conversions',
    v_rows || case when v_rows = 1 then ' conversion' else ' conversions' end,
    jsonb_build_object('rows', v_rows, 'by_provider', v_counts)
  );
  return null;
end;
$$;
revoke all on function private.log_conversion_change() from public, anon, authenticated, service_role;

drop trigger if exists affiliate_conversions_log_insert on public.affiliate_conversions;
create trigger affiliate_conversions_log_insert
  after insert on public.affiliate_conversions
  referencing new table as new_rows
  for each statement execute function private.log_conversion_change();
drop trigger if exists affiliate_conversions_log_update on public.affiliate_conversions;
create trigger affiliate_conversions_log_update
  after update on public.affiliate_conversions
  referencing old table as old_rows new table as new_rows
  for each statement execute function private.log_conversion_change();
drop trigger if exists affiliate_conversions_log_delete on public.affiliate_conversions;
create trigger affiliate_conversions_log_delete
  after delete on public.affiliate_conversions
  referencing old table as old_rows
  for each statement execute function private.log_conversion_change();

-- The live definition of 30/12/2026, plus the Change log row.
create or replace function public.os_set_plugin_secret(p_plugin text, p_key text, p_value text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'vault'
AS $function$
declare
  v_name text;
  v_id uuid;
  v_value text := btrim(coalesce(p_value, ''));
  v_action text;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'Admin role with MFA required' using errcode = '42501';
  end if;
  if p_plugin is null or p_plugin !~ '^[a-z0-9_]{2,40}$'
     or p_key is null or p_key !~ '^[A-Z][A-Z0-9_]{1,63}$' then
    raise exception 'Invalid plugin or credential name' using errcode = '22023';
  end if;
  if length(v_value) > 16384 then
    raise exception 'Credential is too long' using errcode = '22001';
  end if;

  v_name := 'os_plugin:' || p_plugin || ':' || p_key;
  select s.id into v_id from vault.secrets s where s.name = v_name;

  if v_value = '' then
    if v_id is null then
      return;
    end if;
    delete from vault.secrets where id = v_id;
    v_action := 'os_plugin_secret_removed';
  elsif v_id is null then
    v_id := vault.create_secret(v_value, v_name, 'AI OS plugin credential');
    v_action := 'os_plugin_secret_set';
  else
    perform vault.update_secret(v_id, v_value);
    v_action := 'os_plugin_secret_set';
  end if;

  -- Audit trail without the value. audit_logs.record_id is uuid, so it
  -- holds the Vault secret id; the readable name goes in new_data.
  insert into public.audit_logs (action, table_name, record_id, user_id, new_data)
  values (v_action, 'vault.secrets', v_id, auth.uid(),
          jsonb_build_object('plugin_id', p_plugin, 'key', p_key,
                             'secret_name', v_name));
  -- The Change log reads this table. No value here either.
  insert into public.admin_activity_log
    (admin_user_id, action, resource_type, resource_id, resource_name, new_value)
  values (auth.uid(), v_action, 'os_plugin', p_plugin, p_plugin,
          jsonb_build_object('key', p_key));
end;
$function$
;
