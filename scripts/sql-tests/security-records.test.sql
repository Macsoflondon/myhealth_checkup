-- Scenario checks for migrations 20270102132504 to 20270102132514.
-- Run through run-security-records.sh only. Never load into a real project.
-- Everything happens in one transaction that is rolled back at the end.
\set ON_ERROR_STOP 1
begin;

create schema t;
grant usage on schema t to anon, authenticated, service_role;
create function t.ok(p boolean, label text) returns void language plpgsql as $$
begin
  if p is not true then raise exception 'FAIL: %', label; end if;
  raise notice 'ok: %', label;
end $$;
-- True when the statement is refused for lack of a privilege or by a row rule.
create function t.refused(cmd text) returns boolean language plpgsql as $$
begin execute cmd; return false; exception when insufficient_privilege then return true; end $$;
-- The message a statement fails with, or null when it runs.
create function t.error_of(cmd text) returns text language plpgsql as $$
begin execute cmd; return null; exception when others then return sqlerrm; end $$;
create function t.changed(cmd text) returns integer language plpgsql as $$
declare n integer; begin execute cmd; get diagnostics n = row_count; return n; end $$;
-- A browser session: the API role with the user's token.
create function t.sign_in(who uuid, aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', who, 'role', 'authenticated', 'aal', aal)::text, true);
  set local role authenticated;
end $$;
create function t.as_visitor() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
end $$;
-- A server function: the service key, with no signed-in user.
create function t.as_server() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  set local role service_role;
end $$;
-- The database owner, as a migration or a scheduled job runs.
create function t.as_owner() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  reset role;
end $$;

\set admin '00000000-0000-4000-8000-0000000000a1'
\set admin2 '00000000-0000-4000-8000-0000000000a2'
\set member '00000000-0000-4000-8000-0000000000b1'
insert into auth.users (id) values (:'admin'), (:'admin2'), (:'member');
-- On the real schema a new account already gets the "user" role.
insert into public.user_roles (user_id, role) values (:'admin', 'admin'), (:'admin2', 'admin'), (:'member', 'user')
  on conflict do nothing;

-- ---------------------------------------------------------------------------
\echo == The change log, the function log and security scans (20270102132504)
-- ---------------------------------------------------------------------------
select count(*) as log_rows from public.admin_activity_log \gset
insert into public.admin_activity_log (admin_user_id, action, resource_type, created_at)
  values (:'admin2', 'old_row', 'seed', now() - interval '500 days'),
         (null, 'system_row', 'seed', now());
insert into public.edge_function_logs (function_name, status, created_at)
  values ('old-run', 'success', now() - interval '100 days'), ('new-run', 'success', now());
insert into public.security_scan_snapshots (id, findings, has_diff)
  values ('00000000-0000-4000-8000-00000000005c', '[{"id":"kept"}]', true);

select t.sign_in(:'admin');
select t.ok((select count(*) = :log_rows + 2 from public.admin_activity_log), 'an admin reads the change log');
select t.ok((select count(*) = 2 from public.edge_function_logs), 'an admin reads the function log');
insert into public.admin_activity_log (admin_user_id, action, resource_type) values (:'admin2', 'claimed_other', 'x');
insert into public.admin_activity_log (admin_user_id, action, resource_type) values (null, 'claimed_nobody', 'x');
insert into public.admin_activity_log (admin_user_id, action, resource_type) values (:'admin', 'own_row', 'x');
select t.ok((select bool_and(admin_user_id = :'admin') and count(*) = 3 from public.admin_activity_log
  where action in ('claimed_other', 'claimed_nobody', 'own_row')),
  'a row added by a signed-in admin names that admin, whatever it claimed');
select t.ok(t.refused($$update public.admin_activity_log set action = 'edited'$$), 'an admin session cannot edit the change log');
select t.ok(t.refused($$delete from public.admin_activity_log$$), 'an admin session cannot delete from the change log');
select t.ok(t.refused($$truncate public.admin_activity_log$$), 'an admin session cannot empty the change log');
select t.ok(t.refused($$insert into public.edge_function_logs (function_name, status) values ('forged', 'success')$$),
  'an admin session cannot add to the function log');
select t.ok(t.refused($$update public.edge_function_logs set status = 'success'$$), 'an admin session cannot edit the function log');
select t.ok(t.refused($$delete from public.edge_function_logs$$), 'an admin session cannot delete from the function log');
select t.ok(t.refused($$truncate public.edge_function_logs$$), 'an admin session cannot empty the function log');

select t.ok(t.changed($$update public.security_scan_snapshots set acknowledged_at = now(),
  acknowledged_by = '00000000-0000-4000-8000-0000000000a2'$$) = 1, 'an admin marks a security scan as reviewed');
select t.ok((select acknowledged_by = :'admin' from public.security_scan_snapshots),
  'and the reviewer recorded is that admin, whatever the request sent');
select t.ok(t.refused($$update public.security_scan_snapshots set findings = '[]'$$), 'an admin session cannot rewrite what a scan found');
select t.ok(t.refused($$update public.security_scan_snapshots set has_diff = false, acknowledged_at = now()$$),
  'nor change another column while marking it reviewed');
select t.ok(t.refused($$delete from public.security_scan_snapshots$$) and t.refused($$truncate public.security_scan_snapshots$$)
  and t.refused($$insert into public.security_scan_snapshots (findings) values ('[]')$$),
  'nor add, delete or empty scans');

-- On a database built from every migration: the page's own view and the
-- database functions that write the change log.
select to_regclass('public.unified_audit_log') is not null as real_schema \gset
\if :real_schema
select t.ok((select count(*) filter (where source = 'admin_activity_log') = :log_rows + 5
    and count(*) filter (where source = 'edge_function_logs') = 2
  from public.unified_audit_log where source in ('admin_activity_log', 'edge_function_logs')),
  'System logs and Audit console still list both logs for an admin');
select t.sign_in(:'member');
select public.mcp_log_denied_tool_call('get_admin_audit_trail');
select t.sign_in(:'admin');
select t.ok((select admin_user_id = :'member' and success is false from public.admin_activity_log where action = 'mcp.denied'),
  'a refused MCP tool call is still recorded, under the caller');
\endif

select t.sign_in(:'admin', 'aal1');
select t.ok((select count(*) = 0 from public.admin_activity_log) and (select count(*) = 0 from public.edge_function_logs),
  'an admin without two-step sign-in reads neither log');
select t.ok(t.refused($$insert into public.admin_activity_log (action, resource_type) values ('aal1', 'x')$$),
  'and cannot add to the change log');

select t.sign_in(:'member');
select t.ok((select count(*) = 0 from public.admin_activity_log) and (select count(*) = 0 from public.edge_function_logs),
  'a member reads neither log');
select t.ok(t.refused($$insert into public.admin_activity_log (action, resource_type) values ('member', 'x')$$),
  'a member cannot add to the change log');

select t.as_visitor();
select t.ok(t.refused($$select 1 from public.admin_activity_log$$) and t.refused($$select 1 from public.edge_function_logs$$),
  'a visitor reads neither log');
select t.ok(t.refused($$insert into public.admin_activity_log (action, resource_type) values ('visitor', 'x')$$),
  'a visitor cannot add to the change log');

select t.as_server();
insert into public.admin_activity_log (admin_user_id, action, resource_type) values (:'admin2', 'server_row', 'x');
insert into public.edge_function_logs (function_name, status) values ('server-run', 'success');
update public.security_scan_snapshots set findings = '[{"id":"rescanned"}]';
select t.as_owner();
select t.ok((select admin_user_id = :'admin2' from public.admin_activity_log where action = 'server_row'),
  'a server function keeps the admin it was told to record');
select t.ok((select count(*) = 1 from public.edge_function_logs where function_name = 'server-run'),
  'a server function still writes the function log');
select t.ok((select findings = '[{"id":"rescanned"}]' and acknowledged_by = :'admin' from public.security_scan_snapshots),
  'the scan function still writes scans, and keeps the reviewer');

select t.ok((select count(*) = 2 from public.apply_audit_retention() r where r.rows_deleted = 1
  and r.source in ('admin_activity_log', 'edge_function_logs')), 'the retention job still deletes old rows from both logs');
select t.ok(not exists (select 1 from public.admin_activity_log where action = 'old_row')
  and not exists (select 1 from public.edge_function_logs where function_name = 'old-run')
  and exists (select 1 from public.admin_activity_log where action = 'own_row')
  and exists (select 1 from public.edge_function_logs where function_name = 'new-run'),
  'and only the old rows');

-- ---------------------------------------------------------------------------
\echo == Alert recipient changes are recorded (20270102132505)
-- ---------------------------------------------------------------------------
select t.as_owner();
-- Two addresses the owner has allowed (20270102132506).
insert into private.alert_recipient_allowlist (email) values ('ops@example.test'), ('second@example.test');
delete from public.admin_activity_log;

select t.sign_in(:'admin');
insert into public.security_alert_recipients (email, label, alert_types) values ('ops@example.test', 'Ops', '{system_down}');
update public.security_alert_recipients set enabled = false where email = 'ops@example.test';
delete from public.security_alert_recipients where email = 'ops@example.test';
select t.ok((select count(*) = 3
    and count(*) filter (where action = 'alert_recipient_insert') = 1
    and count(*) filter (where action = 'alert_recipient_update') = 1
    and count(*) filter (where action = 'alert_recipient_delete') = 1
  from public.admin_activity_log
  where resource_type = 'security_alert_recipients' and resource_name = 'ops@example.test'),
  'adding, changing and removing a recipient each leave one change log row');
select t.ok((select bool_and(admin_user_id = :'admin' and success) from public.admin_activity_log
  where resource_type = 'security_alert_recipients'), 'each names the admin who made the change');
select t.ok((select old_value ->> 'enabled' = 'true' and new_value ->> 'enabled' = 'false'
  from public.admin_activity_log where action = 'alert_recipient_update'), 'a change keeps the values before and after');
select t.ok((select old_value is null and new_value ->> 'email' = 'ops@example.test' and new_value -> 'alert_types' = '["system_down"]'
    from public.admin_activity_log where action = 'alert_recipient_insert')
  and (select new_value is null and old_value ->> 'label' = 'Ops' from public.admin_activity_log where action = 'alert_recipient_delete'),
  'a new recipient has no before, and a removed one no after');

select t.as_server();
insert into public.security_alert_recipients (email, alert_types) values ('ops@example.test', '{system_down}');
select t.as_owner();
select t.ok((select admin_user_id is null and count(*) = 1 from public.admin_activity_log
  where action = 'alert_recipient_insert' and admin_user_id is null group by admin_user_id),
  'a change made without a signed-in admin is recorded too, under nobody');

select t.sign_in(:'member');
select t.ok(t.refused($$insert into public.security_alert_recipients (email) values ('second@example.test')$$)
  and t.changed($$update public.security_alert_recipients set enabled = false$$) = 0
  and t.changed($$delete from public.security_alert_recipients$$) = 0, 'a member cannot change the recipients');
select t.sign_in(:'admin', 'aal1');
select t.ok(t.changed($$update public.security_alert_recipients set enabled = false$$) = 0,
  'nor an admin without two-step sign-in');
select t.as_owner();
select t.ok((select count(*) = 4 from public.admin_activity_log where resource_type = 'security_alert_recipients'),
  'a refused change leaves no row');

-- The change and its record are one transaction.
alter table public.admin_activity_log add constraint t_log_refused check (action <> 'alert_recipient_update') not valid;
select t.sign_in(:'admin');
select t.ok(t.error_of($$update public.security_alert_recipients set enabled = false where email = 'ops@example.test'$$) like '%t_log_refused%',
  'a change whose record cannot be written does not happen');
select t.ok((select enabled from public.security_alert_recipients where email = 'ops@example.test'), 'the recipient is unchanged');
select t.as_owner();
alter table public.admin_activity_log drop constraint t_log_refused;

-- ---------------------------------------------------------------------------
\echo == Only allowed addresses and sent alert types (20270102132506)
-- ---------------------------------------------------------------------------
select t.as_owner();
select t.ok(not exists (select 1 from public.security_alert_recipients r
  where not exists (select 1 from private.alert_recipient_allowlist a where a.email = lower(btrim(r.email)))),
  'every recipient there was when the list was made is on it');
\if :real_schema
\else
-- The stand-in database held two recipients before the migration ran.
select t.ok((select array_agg(email order by email) = array['ops@example.test', 'owner@example.test', 'retired@example.test', 'second@example.test']
  from private.alert_recipient_allowlist), 'the list starts with the recipients of that day, in lower case, and no other address');
select t.ok((select alert_types = array['system_down', 'cron_failure'] from public.security_alert_recipients
  where lower(email) = 'retired@example.test'), 'a type that is no longer sent was taken off its recipient, the rest kept in order');
\endif

select t.sign_in(:'admin');
select t.ok((select array_agg(email order by email) @> array['ops@example.test', 'second@example.test']
    and bool_and(in_use = (email <> 'second@example.test'))
  from public.admin_alert_recipient_addresses()), 'the page reads the allowed addresses, and which are recipients now');
select t.ok(t.error_of($$insert into public.security_alert_recipients (email, alert_types) values ('outsider@example.test', '{system_down}')$$)
  = 'This address is not on the list of allowed alert recipients', 'an admin cannot add an address that is not on the list');
select t.ok(t.error_of($$update public.security_alert_recipients set email = 'outsider@example.test' where email = 'ops@example.test'$$)
  = 'This address is not on the list of allowed alert recipients', 'nor change a recipient to one');
select t.ok(t.error_of($$update public.security_alert_recipients set alert_types = '{system_down,price_drop}' where email = 'ops@example.test'$$)
  = 'Unknown alert type: price_drop', 'nor store an alert type that is not sent');
select t.ok(t.error_of($$update public.security_alert_recipients set alert_types = array['system_down', null] where email = 'ops@example.test'$$)
  = 'Unknown alert type: null', 'nor an empty one');
insert into public.security_alert_recipients (email, alert_types) values ('  Second@Example.TEST ', '{system_down,soc_incident_opened}');
select t.ok((select count(*) = 1 from public.security_alert_recipients where email = 'second@example.test'),
  'an allowed address is stored trimmed and in lower case');
select t.ok(t.error_of($$insert into public.security_alert_recipients (email, alert_types) values ('SECOND@example.test', '{system_down}')$$)
  like '%security_alert_recipients_email_key%', 'so the same address cannot be added twice in another case');
select t.ok(t.changed($$update public.security_alert_recipients set enabled = false, label = 'Paused' where email = 'second@example.test'$$) = 1,
  'a recipient can still be paused and renamed');
select t.ok(t.refused($$insert into private.alert_recipient_allowlist (email) values ('outsider@example.test')$$),
  'an admin session cannot add to the list');
select t.sign_in(:'member');
select t.ok(t.error_of($$select * from public.admin_alert_recipient_addresses()$$) = 'Admin role required', 'a member cannot read the list');
select t.sign_in(:'admin', 'aal1');
select t.ok(t.error_of($$select * from public.admin_alert_recipient_addresses()$$) = 'Admin role required',
  'nor an admin without two-step sign-in');
select t.as_visitor();
select t.ok(t.refused($$select * from public.admin_alert_recipient_addresses()$$), 'nor a visitor');
select t.as_server();
select t.ok(t.error_of($$insert into public.security_alert_recipients (email, alert_types) values ('outsider@example.test', '{system_down}')$$)
  = 'This address is not on the list of allowed alert recipients', 'a server function cannot add an outside address either');
select t.ok(t.refused($$insert into private.alert_recipient_allowlist (email) values ('outsider@example.test')$$)
  and t.refused($$select 1 from private.alert_recipient_allowlist$$), 'and holds no right on the list');
select t.as_owner();
select t.ok(t.error_of($$insert into private.alert_recipient_allowlist (email) values ('Mixed@Example.test')$$) like '%alert_recipient_allowlist_email_check%',
  'the list itself holds lower case addresses only');

-- ---------------------------------------------------------------------------
\echo == The record of who read health data (20270102132507)
-- ---------------------------------------------------------------------------
select t.as_owner();
select t.ok((select prosecdef and proconfig = array['search_path=""'] from pg_proc
  where oid = 'public.log_data_access_with_reason(text, uuid, text, text, text)'::regprocedure),
  'the read log function runs as its owner, with an empty search path');

select t.sign_in(:'member', 'aal1');
select t.ok(public.log_data_access_with_reason('uploaded_test_results', null, 'FHIR_SELF_EXPORT', 'Own export', 'C3') is not null,
  'a signed-in user can record a read of health data');
select t.ok((select count(*) = 1 and bool_and(user_id = :'member' and action = 'READ' and data_classification = 'C3'
    and reason_code = 'FHIR_SELF_EXPORT')
  from public.audit_logs where table_name = 'uploaded_test_results'), 'the row names that user and the reason, and the user can read it back');
select t.ok(t.refused($$insert into public.audit_logs (action, table_name) values ('READ', 'forged')$$),
  'and still cannot write the data access log directly');
select t.ok(t.error_of($$select public.log_data_access_with_reason('t', null, 'no')$$) like '%reason_code is required%'
  and t.error_of($$select public.log_data_access_with_reason('t', null, 'reason', null, 'C9')$$) like '%invalid data_classification%',
  'a read needs a reason and a known classification');

select t.as_visitor();
select t.ok(t.refused($$select public.log_data_access_with_reason('t', null, 'visitor')$$), 'a visitor cannot call the read log');

select t.as_server();
select t.ok(public.log_data_access_with_reason('data_sharing_grants', '00000000-0000-4000-8000-00000000009a',
  'DATA_SHARING_GRANT_ACCESS', 'Recipient accessed grant', 'C3') is not null,
  'a server function can record a read by a recipient who has no account');
select t.as_owner();
select t.ok((select user_id is null and record_id = '00000000-0000-4000-8000-00000000009a' from public.audit_logs
  where reason_code = 'DATA_SHARING_GRANT_ACCESS'), 'that row names the sharing grant and no user');
select t.ok(t.error_of($$select public.log_data_access_with_reason('t', null, 'direct session')$$) like '%authentication required%',
  'a database session with neither a user nor the service key is refused');
select t.sign_in(:'admin2');
select t.ok((select count(*) = 2 from public.audit_logs where action = 'READ'), 'an admin reads every row of the data access log');
select t.sign_in(:'admin');
select t.ok(t.changed($$update public.audit_logs set reason_code = 'edited'$$) = 0 and t.changed($$delete from public.audit_logs$$) = 0,
  'and no session can edit or delete one');

-- ---------------------------------------------------------------------------
\echo == Backup codes (20270102132508)
-- ---------------------------------------------------------------------------
\set salt '00112233445566778899aabbccddeeff'
\set hash 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
select t.as_owner();
-- A code issued before the change: unsalted, with no parameters beside it.
insert into public.mfa_backup_codes (user_id, code_hash) values (:'admin', repeat('b', 64));
select t.ok((select hash_algorithm = 'sha256' and hash_iterations is null and hash_salt is null
  from public.mfa_backup_codes where user_id = :'admin'), 'a code from before the change is marked as the old format');

select t.as_server();
select t.ok(public.store_mfa_backup_codes(:'admin', jsonb_build_array(
    jsonb_build_object('hash', :'hash', 'salt', :'salt', 'iterations', 210000),
    jsonb_build_object('hash', repeat('c', 64), 'salt', repeat('1', 32), 'iterations', 600000))) = 2,
  'the server stores a new set of codes');
select t.ok((select count(*) = 2 and bool_and(hash_algorithm = 'pbkdf2-sha256' and used_at is null)
    and min(hash_iterations) = 210000 and max(hash_iterations) = 600000
  from public.mfa_backup_codes where user_id = :'admin'),
  'the set replaces the old codes, and each code keeps its own salt and iteration count');
select t.ok(t.error_of(format($$select public.store_mfa_backup_codes(%L, '[{"hash":"%s","salt":"%s","iterations":209999}]')$$,
    :'admin', :'hash', :'salt')) like '%mfa_backup_codes_hash_format%', 'a code with fewer than 210,000 iterations is refused');
select t.ok(t.error_of(format($$select public.store_mfa_backup_codes(%L, '[{"hash":"%s","salt":"0011","iterations":210000}]')$$,
    :'admin', :'hash')) like '%mfa_backup_codes_hash_format%', 'a code without a 16-byte salt is refused');
select t.ok(t.error_of(format($$select public.store_mfa_backup_codes(%L, '[{"hash":"short","salt":"%s","iterations":210000}]')$$,
    :'admin', :'salt')) like '%mfa_backup_codes_hash_format%', 'a hash of the wrong length is refused');
select t.ok(t.error_of(format($$select public.store_mfa_backup_codes(%L, '[]')$$, :'admin')) like '%Between 1 and 20 codes%'
  and t.error_of($$select public.store_mfa_backup_codes(null, '[{}]')$$) like '%An account is required%',
  'an empty set, or one for no account, is refused');
select t.ok((select count(*) = 2 from public.mfa_backup_codes where user_id = :'admin'), 'a refused set leaves the stored codes as they were');
update public.mfa_backup_codes set used_at = now() where user_id = :'admin' and code_hash = :'hash';

select t.sign_in(:'admin', 'aal1');
select t.ok((select count(*) = 2 and count(used_at) = 1 and bool_and(hash_algorithm = 'pbkdf2-sha256')
  from (select id, user_id, used_at, created_at, hash_algorithm from public.mfa_backup_codes) c),
  'a session sees that its codes exist, which are used and their format');
select t.ok(t.refused($$select code_hash from public.mfa_backup_codes$$), 'a session cannot read a backup code hash');
select t.ok(t.refused($$select hash_salt from public.mfa_backup_codes$$) and t.refused($$select * from public.mfa_backup_codes$$),
  'nor a salt, nor every column at once');
select t.ok(t.refused($$delete from public.mfa_backup_codes$$) and t.refused($$update public.mfa_backup_codes set used_at = null$$)
  and t.refused(format($$insert into public.mfa_backup_codes (user_id, code_hash) values (%L, 'x')$$, :'admin')),
  'a session cannot add, change or delete a code');
select t.ok(t.refused(format($$select public.store_mfa_backup_codes(%L, '[]')$$, :'admin')), 'a session cannot store codes itself');
select t.sign_in(:'admin', 'aal2');
select t.ok(t.error_of($$select public.regenerate_mfa_backup_codes()$$) like '%made by the mfa-recovery function%',
  'the old function no longer makes codes in the old format');
select t.sign_in(:'admin2');
select t.ok((select count(*) = 0 from (select id from public.mfa_backup_codes) c), 'another account, admin or not, sees none of them');
select t.as_visitor();
select t.ok(t.refused($$select id from public.mfa_backup_codes$$), 'a visitor reads nothing');

-- ---------------------------------------------------------------------------
\echo == Acknowledging an alert (20270102132509)
-- ---------------------------------------------------------------------------
\set alert '00000000-0000-4000-8000-0000000000e1'
select t.as_server();
insert into public.scraper_alerts (id, provider_id, alert_type, severity, message)
  values (:'alert', 'medichecks', 'below_floor', 'critical', '12 tests listed, at least 80 expected');
select t.as_owner();
delete from public.admin_activity_log;

select t.sign_in(:'admin');
select t.ok(public.admin_acknowledge_alert(:'alert'), 'an admin acknowledges an alert');
select t.ok((select acknowledged and acknowledged_by = :'admin' and acknowledged_at is not null
    and message = '12 tests listed, at least 80 expected' and severity = 'critical'
  from public.scraper_alerts where id = :'alert'), 'the alert names that admin and the time, and nothing else changed');
select t.ok((select count(*) = 1 and bool_and(admin_user_id = :'admin' and resource_id = :'alert'
    and resource_name = 'medichecks: below_floor' and old_value ->> 'acknowledged' = 'false'
    and new_value ->> 'acknowledged' = 'true' and new_value ->> 'acknowledged_by' = :'admin')
  from public.admin_activity_log where action = 'alert_acknowledged'), 'and the change log records who acknowledged it');
select t.ok(public.admin_acknowledge_alert(:'alert', true) is false
  and (select count(*) = 1 from public.admin_activity_log where resource_type = 'scraper_alerts'),
  'acknowledging it again changes and records nothing');

select t.sign_in(:'admin2');
select t.ok(public.admin_acknowledge_alert(:'alert', false), 'an admin reopens an acknowledged alert');
select t.ok((select not acknowledged and acknowledged_by is null and acknowledged_at is null
  from public.scraper_alerts where id = :'alert'), 'the alert is open again, with nobody recorded against it');
select t.ok((select count(*) = 1 and bool_and(admin_user_id = :'admin2' and old_value ->> 'acknowledged_by' = :'admin'
    and new_value ->> 'acknowledged' = 'false' and new_value -> 'acknowledged_by' = 'null')
  from public.admin_activity_log where action = 'alert_reopened'), 'and the change log records who reopened it, and who had acknowledged it');
select t.ok(public.admin_acknowledge_alert(:'alert', false) is false, 'reopening an open alert changes nothing');
select t.ok(t.error_of($$select public.admin_acknowledge_alert('00000000-0000-4000-8000-0000000000ee')$$) = 'This alert no longer exists'
  and t.error_of($$select public.admin_acknowledge_alert(null)$$) = 'An alert and a state are required'
  and t.error_of(format($$select public.admin_acknowledge_alert(%L, null)$$, :'alert')) = 'An alert and a state are required',
  'an alert that is gone, or a request without one, is refused in plain words');

select t.ok(t.refused($$update public.scraper_alerts set acknowledged = true$$)
  and t.refused($$update public.scraper_alerts set message = 'All fine', severity = 'info'$$)
  and t.refused($$delete from public.scraper_alerts$$) and t.refused($$truncate public.scraper_alerts$$)
  and t.refused($$insert into public.scraper_alerts (provider_id, alert_type, message) values ('x', 'no_data', 'm')$$),
  'an admin session cannot change, add or delete an alert any other way');
select t.ok((select count(*) = 1 from public.scraper_alerts), 'an admin still reads the alerts');

select t.sign_in(:'member');
select t.ok(t.error_of(format($$select public.admin_acknowledge_alert(%L)$$, :'alert')) = 'Admin role required', 'a member cannot acknowledge an alert');
select t.sign_in(:'admin', 'aal1');
select t.ok(t.error_of(format($$select public.admin_acknowledge_alert(%L)$$, :'alert')) = 'Admin role required',
  'nor an admin without two-step sign-in');
select t.as_visitor();
select t.ok(t.refused(format($$select public.admin_acknowledge_alert(%L)$$, :'alert')), 'nor a visitor');

-- The syncs and SOC watch close and reopen alerts with the service role.
select t.as_server();
select t.ok(t.changed($$update public.scraper_alerts set acknowledged = true, acknowledged_at = now() where acknowledged = false$$) = 1
  and t.changed($$update public.scraper_alerts set acknowledged = false, acknowledged_by = null, acknowledged_at = null$$) = 1,
  'a server function still closes and reopens alerts');
select t.as_owner();
select t.ok((select count(*) = 2 from public.admin_activity_log where resource_type = 'scraper_alerts'),
  'only an admin''s own acknowledgement is written to the change log');

-- ---------------------------------------------------------------------------
\echo == has_role answers for the caller (20270102132510)
-- ---------------------------------------------------------------------------
-- More cases, with a suspended admin, are in access-rules.test.sql.
select t.sign_in(:'admin');
select t.ok(public.has_role(:'admin', 'admin') and public.has_role((select auth.uid()), 'admin'),
  'an admin with two-step sign-in is an admin');
select t.ok(not public.has_role(:'admin2', 'admin') and not public.has_role(:'member', 'user'),
  'an admin cannot ask which role another account holds');
select t.sign_in(:'member');
select t.ok(public.has_role(:'member', 'user') and not public.has_role(:'member', 'admin'), 'a member is answered about their own roles');
select t.ok(not public.has_role(:'admin', 'admin') and not public.has_role(:'admin2', 'admin'), 'a member cannot ask who is an admin');
select t.as_server();
select t.ok(public.has_role(:'member', 'user') and not public.has_role(:'admin', 'admin'),
  'a server function is answered as before: any account''s role, and never admin without a two-step session');
select t.as_visitor();
select t.ok(t.refused(format($$select public.has_role(%L, 'user')$$, :'member')), 'a visitor cannot reach the role check');
\if :real_schema
-- The admin functions behind Crux Control check the role the same way.
select t.sign_in(:'admin');
select t.ok(coalesce(t.error_of('select public.admin_platform_health()'), '') not like '%required%'
  and coalesce(t.error_of('select public.admin_price_sync_status()'), '') not like '%required%'
  and coalesce(t.error_of('select public.admin_live_metrics()'), '') not like '%required%'
  and coalesce(t.error_of('select public.admin_function_stats(24)'), '') not like '%required%'
  and coalesce(t.error_of('select public.admin_soc_summary(7)'), '') not like '%required%'
  and coalesce(t.error_of('select * from public.admin_cron_overview()'), '') not like '%required%',
  'Crux Control''s figures still open for an admin with two-step sign-in');
select t.sign_in(:'member');
select t.ok(t.error_of('select public.admin_platform_health()') like '%Admin role required%'
  and t.error_of('select public.admin_live_metrics()') like '%Admin role required%', 'and stay closed to a member');
\endif

-- ---------------------------------------------------------------------------
\echo == The clean-up helper is the owner's alone (20270102132511)
-- ---------------------------------------------------------------------------
select t.as_owner();
select t.ok(public.run_logged_cleanup('t-clean-up',
    $$delete from public.edge_function_logs where created_at < now() - interval '30 days'$$) is not null,
  'a scheduled clean-up still runs through the helper');
select t.ok((select status = 'success' and finished_at is not null from public.cron_run_log where job_name = 't-clean-up'),
  'and still logs how it ended');
select t.ok(not has_function_privilege('service_role', 'public.run_logged_cleanup(text, text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.run_logged_cleanup(text, text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.run_logged_cleanup(text, text)', 'EXECUTE'),
  'only the database owner may call it');
select t.as_server();
select t.ok(t.refused($$select public.run_logged_cleanup('x', 'alter role anon superuser')$$),
  'the service key can no longer run SQL as the owner through it');
select t.sign_in(:'admin');
select t.ok(t.refused($$select public.run_logged_cleanup('x', 'select 1')$$), 'nor an admin session');
select t.as_owner();
select t.ok(not exists (select 1 from public.cron_run_log where job_name = 'x'), 'a refused call leaves no trace of a run');

-- ---------------------------------------------------------------------------
\echo == The service key goes to this project only (20270102132512)
-- ---------------------------------------------------------------------------
\set fn 'https://clvuioagsgfadynuvodj.supabase.co/functions/v1/'
select t.as_owner();
select vault.create_secret('test-service-key', 'service_role_key')
where not exists (select 1 from vault.decrypted_secrets where name = 'service_role_key');
select count(*) as queued from net.http_request_queue \gset
select t.ok(public.call_edge_with_service_role(:'fn' || 'soc-cluster', '{"source":"cron"}') is not null
  and public.call_edge_with_service_role(:'fn' || 'os-plugins?action=sync') is not null
  and public.call_edge_with_service_role('https://clvuioagsgfadynuvodj.functions.supabase.co/security-alert-notify') is not null,
  'a scheduled job still calls a function of this project');
select t.ok((select count(*) = 3 and bool_and(headers ->> 'Authorization' = 'Bearer ' || (select decrypted_secret
      from vault.decrypted_secrets where name = 'service_role_key')
    and headers ->> 'apikey' is not null and timeout_milliseconds = 120000 and method = 'POST')
  from (select * from net.http_request_queue order by id desc limit 3) sent),
  'with the service key and the two-minute limit, as before');
select t.ok((select bool_and(t.error_of(format('select public.call_edge_with_service_role(%L)', u))
    = 'Refusing to send the service role key to a URL that is not a function of this project')
  from unnest(array[
    'https://abcdefghijklmnopqrst.supabase.co/functions/v1/soc-cluster',
    'https://clvuioagsgfadynuvodj.supabase.co.example.test/functions/v1/soc-cluster',
    'https://clvuioagsgfadynuvodj.supabase.co@example.test/functions/v1/soc-cluster',
    'https://example.test/?next=https://clvuioagsgfadynuvodj.supabase.co/functions/v1/soc-cluster',
    'http://clvuioagsgfadynuvodj.supabase.co/functions/v1/soc-cluster',
    'https://clvuioagsgfadynuvodj.supabase.co/rest/v1/user_roles',
    'https://clvuioagsgfadynuvodj.supabase.co/functions/v1/',
    'https://clvuioagsgfadynuvodj.supabase.co/functions/v1/../../rest/v1/user_roles',
    'HTTPS://CLVUIOAGSGFADYNUVODJ.SUPABASE.CO/functions/v1/soc-cluster',
    ' https://clvuioagsgfadynuvodj.supabase.co/functions/v1/soc-cluster',
    'https://example.test/collect',
    '']) u), 'a URL that is not a function of this project is refused, however it is dressed');
select t.ok(t.error_of('select public.call_edge_with_service_role(null)')
  = 'Refusing to send the service role key to a URL that is not a function of this project', 'and so is no URL at all');
select t.ok((select count(*) = :queued + 3 from net.http_request_queue), 'nothing was sent for a refused URL');
select t.sign_in(:'admin');
select t.ok(t.refused(format('select public.call_edge_with_service_role(%L)', :'fn' || 'soc-cluster')), 'a session still cannot call the helper');

-- ---------------------------------------------------------------------------
\echo == Public reads never ask for a role (20270102132513)
-- ---------------------------------------------------------------------------
\set shown '00000000-0000-4000-8000-0000000000c1'
\set hidden '00000000-0000-4000-8000-0000000000c2'
select t.as_server();
insert into public.curated_test_profiles (id, slug, name, is_published)
  values (:'shown', 't-shown', 'Published profile', true), (:'hidden', 't-hidden', 'Draft profile', false);
\if :real_schema
\else
-- The stand-in tables hold no link to the biomarker tables, so rows fit here.
insert into public.curated_test_profile_biomarkers (curated_test_profile_id, biomarker_id)
  values (:'shown', gen_random_uuid()), (:'hidden', gen_random_uuid());
insert into public.reference_range_contexts (biomarker_id, governance_status, is_active)
  values (gen_random_uuid(), 'approved', true), (gen_random_uuid(), 'draft', true), (gen_random_uuid(), 'approved', false);
\endif

select t.as_visitor();
select t.ok(t.error_of('select count(*) from public.curated_test_profiles') is null
  and (select array_agg(slug) = array['t-shown'] from public.curated_test_profiles where slug like 't-%'),
  'a visitor reads the published profile, and a draft beside it no longer fails the read');
select t.ok(t.error_of('select count(*) from public.curated_test_profile_biomarkers') is null
  and t.error_of('select count(*) from public.reference_range_contexts') is null,
  'the other two public reads run for a visitor as well');
select t.sign_in(:'member', 'aal1');
select t.ok((select array_agg(slug) = array['t-shown'] from public.curated_test_profiles where slug like 't-%'),
  'a member reads what a visitor reads');
select t.sign_in(:'admin');
select t.ok((select count(*) = 2 from public.curated_test_profiles where slug like 't-%'), 'an admin with two-step sign-in reads the draft too');
select t.sign_in(:'admin', 'aal1');
select t.ok((select count(*) = 1 from public.curated_test_profiles where slug like 't-%'), 'an admin without it reads what a visitor reads');
\if :real_schema
\else
select t.as_visitor();
select t.ok((select count(*) = 1 from public.curated_test_profile_biomarkers) and (select count(*) = 1 from public.reference_range_contexts),
  'a visitor reads only the biomarkers of a published profile, and only an approved, active range');
select t.sign_in(:'admin');
select t.ok((select count(*) = 2 from public.curated_test_profile_biomarkers) and (select count(*) = 3 from public.reference_range_contexts),
  'an admin reads every biomarker link and every range');
\endif

select t.as_owner();
select t.ok(not exists (
  select 1 from pg_policies p
  where p.schemaname = 'public' and p.roles && array['anon', 'public']::name[]
    and coalesce(p.qual, '') || coalesce(p.with_check, '') ~ 'has_role\('
    and has_table_privilege('anon', format('%I.%I', p.schemaname, p.tablename),
      case p.cmd when 'ALL' then 'SELECT, INSERT, UPDATE, DELETE' else p.cmd end)),
  'no policy a visitor can reach asks for a role, on any table');

-- ---------------------------------------------------------------------------
\echo == Left-over grants (20270102132514)
-- ---------------------------------------------------------------------------
\set locked '(biomarker_hub|provider_test_biomarkers|known_scrape_junk_labels|biomarker_category_map|clinical_loinc_mappings|clinical_snomed_mappings|biomarker_library_public|biomarkers_library|biomarker_data_quality|biomarker_guard|biomarker_ddl_guard|biomarker_lock_|refresh_provider_test_biomarkers)'
select current_setting('server_version_num')::integer >= 170000 as has_maintain \gset
select t.as_owner();
select t.ok(not has_function_privilege('anon', 'public.resolve_categories_for_text(text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.resolve_categories_for_text(text)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.resolve_categories_for_text(text)', 'EXECUTE'),
  'neither a visitor nor a session can run the category matcher');
select t.ok((select count(*) = 2 and bool_and(p.prosecdef
    and has_function_privilege(p.proowner, 'public.resolve_categories_for_text(text)', 'EXECUTE'))
  from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('provider_tests_autoclassify', 'provider_tests_autoclassify_upd')),
  'the two triggers that use it run as their owner, who still may');
select t.ok(not has_function_privilege('anon', 'public.mcp_run_status_class(text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.provider_test_product_path(text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.mcp_run_status_class(text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.provider_test_product_path(text)', 'EXECUTE'),
  'a visitor cannot run the two text helpers, and a session that needs them still can');
select t.ok((select count(*) = 4 and bool_and(not has_function_privilege('anon', p.oid, 'EXECUTE')
    and not has_function_privilege('authenticated', p.oid, 'EXECUTE'))
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where (n.nspname, p.proname) in (('public', 'categories_set_path'), ('public', 'os_plugin_settings_touch'),
    ('public', 'validate_live_comparison_panel_rows'), ('private', 'tests_master_normalise_sample_type'))),
  'the four trigger functions are no longer granted to anyone who cannot use the grant');
\if :real_schema
-- On a database built from every migration: nothing else is left open.
select t.ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prokind = 'f'
    and (p.proacl is null or exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE'))
    and p.proname not in ('mcp_find_tests_by_biomarker', 'mcp_get_provider', 'mcp_list_categories', 'mcp_list_providers')
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')),
  'no function is executable by everyone, except the four public MCP read tools');
-- The rule above reads the grant to PUBLIC alone. By default a session also gets the right to call each new
-- function, so a revoke that leaves "authenticated" out opens it. The rights themselves are listed here.
-- A function that runs as its owner passes row level security: a new one in either list is a decision.
select string_agg(p.proname, ' ' order by p.proname collate "C") filter (where has_function_privilege('anon', p.oid, 'EXECUTE')) as visitor_may,
  string_agg(p.proname, ' ' order by p.proname collate "C") filter (where p.prosecdef
    and has_function_privilege('authenticated', p.oid, 'EXECUTE')
    and p.proname !~ '^(admin|record)_') as session_may
from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
  and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') \gset
select t.ok(:'visitor_may' = 'has_role mcp_find_tests_by_biomarker mcp_get_provider mcp_list_categories mcp_list_providers personal_health_records_enabled', 'a visitor may call these functions and no other: ' || :'visitor_may');
select t.ok(:'session_may' = 'log_data_access_with_reason mcp_log_denied_tool_call mcp_web_vitals_summary os_plugin_secret_status os_set_plugin_secret personal_health_records_enabled', 'a session may call these owner-run functions and no other, those of the admin and the health record aside: ' || :'session_may');
-- By default a visitor may read a new table and a session may also write to it. The suites beside each migration have no such
-- default, so a lost revoke shows only here.
select t.ok(not has_table_privilege('anon', 'public.provider_accreditations', 'SELECT, INSERT, UPDATE, DELETE')
  and has_column_privilege('anon', 'public.provider_accreditations', 'scheme', 'SELECT')
  and not has_table_privilege('authenticated', 'public.provider_accreditations', 'SELECT, INSERT, UPDATE, DELETE'),
  'a visitor reads the shown columns of the accreditation record and no other');
select t.ok(not exists (select 1 from unnest(array['anon', 'authenticated']) who
    where has_table_privilege(who, 'public.consumer_complaints', 'SELECT, INSERT, UPDATE, DELETE')
      or has_table_privilege(who, 'public.affiliate_click_cap_hits', 'INSERT, UPDATE, DELETE')
      or has_table_privilege(who, 'public.api_v1_tests', 'SELECT')
      or has_table_privilege(who, 'public.api_v1_providers', 'SELECT')
      or has_table_privilege(who, 'public.api_v1_biomarker_offers', 'SELECT'))
  and not has_table_privilege('anon', 'public.affiliate_click_cap_hits', 'SELECT'),
  'complaints, click limits and the views behind the public API are open to neither');
\endif

\if :real_schema
\else
-- A trigger fires without the writer holding EXECUTE on its function.
select t.sign_in(:'admin');
update public.os_plugin_settings set enabled = true where plugin = 'ga4';
select t.ok((select enabled and updated_at > '2026-06-01' from public.os_plugin_settings where plugin = 'ga4'),
  'a session''s write still fires a trigger whose function it may not execute');
select t.as_server();
insert into public.category_aliases values ('00000000-0000-4000-8000-0000000000ca', 'thyroid', 'contains');
insert into public.stub_provider_tests (id, test_name) values ('00000000-0000-4000-8000-0000000000d1', 'Advanced Thyroid Check');
select t.ok((select count(*) = 1 from public.category_test_mapping where provider_test_id = '00000000-0000-4000-8000-0000000000d1'),
  'a new test is still given its categories by the trigger');
select t.as_owner();
select t.ok(has_table_privilege('authenticated', 'public.biomarker_hub', 'TRUNCATE')
  and has_table_privilege('anon', 'public.biomarker_hub', 'TRIGGER'), 'a locked biomarker table keeps the grants it had');
\endif

select t.as_owner();
select t.ok(not has_table_privilege('authenticated', 'public.audit_retention_policy', 'TRUNCATE')
  and has_table_privilege('authenticated', 'public.audit_retention_policy', 'SELECT'),
  'a session can no longer empty the retention settings, and an admin still reads them');
select t.ok(not exists (
  select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace, unnest(array['anon', 'authenticated']) who
  where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f') and c.relname !~ :'locked'
    and has_table_privilege(who, c.oid, 'TRUNCATE, REFERENCES, TRIGGER')),
  'no visitor or session can empty, reference or add a trigger to any table');
\if :has_maintain
select t.ok(not exists (
  select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace, unnest(array['anon', 'authenticated']) who
  where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f') and c.relname !~ :'locked'
    and has_table_privilege(who, c.oid, 'MAINTAIN')), 'nor run maintenance on one');
\endif
select t.ok(has_table_privilege('authenticated', 'public.admin_activity_log', 'SELECT, INSERT')
  and has_table_privilege('authenticated', 'public.security_alert_recipients', 'SELECT, INSERT, UPDATE, DELETE')
  and has_table_privilege('service_role', 'public.admin_activity_log', 'TRUNCATE'),
  'the rights a session and the server use are still there');
create table public.t_made_later (id integer primary key);
select t.ok(not has_table_privilege('authenticated', 'public.t_made_later', 'TRUNCATE, REFERENCES, TRIGGER')
  and not has_table_privilege('anon', 'public.t_made_later', 'TRUNCATE, REFERENCES, TRIGGER'),
  'a table made after this gets none of them by default');
\if :real_schema
select t.ok(has_table_privilege('authenticated', 'public.t_made_later', 'SELECT')
  and has_table_privilege('service_role', 'public.t_made_later', 'TRUNCATE'),
  'and still gets the rights the Data API uses');
-- 31 tables grant a visitor SELECT with no policy that admits one. That is
-- safe only while row level security is on for each.
select t.ok(not exists (
  select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
    and has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE')),
  'every table a visitor holds a right on has row level security on');
\endif

-- ---------------------------------------------------------------------------
\echo == No view a visitor may select refuses them (20270102132557)
-- ---------------------------------------------------------------------------
select t.as_owner();
create function t.views_that_refuse_a_visitor() returns text[] language plpgsql as $$
declare
  v text;
  refused text[] := '{}';
begin
  for v in
    select format('%I.%I', n.nspname, c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('v', 'm') and has_table_privilege('anon', c.oid, 'SELECT')
    order by 1
  loop
    perform t.as_visitor();
    begin
      execute format('select * from %s limit 1', v);
    exception when insufficient_privilege then refused := refused || v;
    end;
    perform t.as_owner();
  end loop;
  return refused;
end $$;
-- The check sees the fault it is for.
savepoint before_fault;
grant select on public.provider_image_audit_latest to anon;
select t.ok(t.views_that_refuse_a_visitor() = array['public.provider_image_audit_latest'],
  'a view whose table refuses a visitor is found');
rollback to savepoint before_fault;
select t.views_that_refuse_a_visitor()::text as refusing \gset
select t.ok(:'refusing' = '{}', 'every view a visitor may select answers them. Refusing: ' || :'refusing');
select t.sign_in(:'admin');
select t.ok(t.error_of('select provider_id, total, ok from public.provider_image_audit_latest') is null,
  'an admin still reads the picture check summary');
select t.as_owner();

-- ---------------------------------------------------------------------------
\echo == A recovery ends the account's sessions (recovery_ends_open_sessions)
-- ---------------------------------------------------------------------------
\set session1 '00000000-0000-4000-8000-00000000e001'
\set session2 '00000000-0000-4000-8000-00000000e002'
\set session3 '00000000-0000-4000-8000-00000000e003'
insert into auth.sessions (id, user_id) values
  (:'session1', :'admin'), (:'session2', :'admin'), (:'session3', :'admin2');
insert into auth.refresh_tokens (session_id) values (:'session1'), (:'session2'), (:'session3');
-- A browser session whose token names it, as the sign-in service makes one.
create function t.sign_in_with(who uuid, session text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', who, 'role', 'authenticated', 'aal', 'aal2', 'session_id', session)::text, true);
  set local role authenticated;
end $$;
create function t.is_admin() returns boolean language sql as
  $$ select public.has_role(auth.uid(), 'admin'::public.app_role) $$;

select t.sign_in_with(:'admin', :'session1');
select t.ok(t.is_admin(), 'an admin whose session is open is an admin');
select t.ok((select count(*) > 0 from public.admin_activity_log), 'and reads the change log');
select t.ok(t.refused(format('select public.end_account_sessions(%L)', :'admin2')),
  'an admin cannot sign another account out');
select t.as_visitor();
select t.ok(t.refused(format('select public.end_account_sessions(%L)', :'admin')), 'nor can a visitor');
select t.as_server();
select t.ok(t.error_of('select public.end_account_sessions(null)') = 'An account is required', 'no account, no change');
select t.ok(public.end_account_sessions(:'admin') = 2, 'a recovery ends both sessions of the account');
select t.ok(public.end_account_sessions(:'admin') = 0, 'a second call finds none and does not fail');
select t.as_owner();
select t.ok((select array_agg(id::text) = array[:'session3'] from auth.sessions), 'the other account stays signed in');
select t.ok((select array_agg(session_id::text) = array[:'session3'] from auth.refresh_tokens),
  'no session that ended can be renewed');

select t.sign_in_with(:'admin', :'session1');
select t.ok(not t.is_admin(), 'a token that outlives its session is not an admin''s');
select t.ok((select count(*) = 0 from public.admin_activity_log), 'and reads no change log');
select t.sign_in_with(:'admin2', :'session3');
select t.ok(t.is_admin(), 'the other admin still is one');
select t.sign_in_with(:'admin', :'session3');
select t.ok(not t.is_admin(), 'another account''s session does not count');
select t.sign_in_with(:'admin', 'not-a-session');
select t.ok(not t.is_admin(), 'nor does a session id that is not one');
select t.sign_in(:'admin');
select t.ok(t.is_admin(), 'a token that names no session is answered as before');
select t.sign_in_with(:'member', null);
select t.ok(public.has_role(auth.uid(), 'user'::public.app_role), 'a member''s role needs no session check');
select t.as_owner();

rollback;
\echo ALL PASSED
