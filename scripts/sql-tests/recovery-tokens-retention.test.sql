-- Admin recovery tokens (migration 20270102120600), deleted by the real daily
-- job. Run by run-db-housekeeping.sh after its own checks.
\set ON_ERROR_STOP 1
select t.ok(
  (select count(*) = 1 and bool_and(time_column = 'created_at' and retention_days = 400)
     from public.audit_retention_policy where source = 'admin_recovery_tokens'),
  'recovery tokens have one rule, 400 days, however often the migration runs');
select t.ok(
  (select rows_deleted = 0 from public.apply_audit_retention() where source = 'admin_recovery_tokens'),
  'the job accepts the rule, and on the empty table live has it deletes nothing');

insert into auth.users (id) values ('00000000-0000-0000-0000-00000000aa01') on conflict do nothing;
insert into public.admin_recovery_tokens (token_hash, target_user_id, target_email, issued_by, expires_at, used_at, created_at)
select h, '00000000-0000-0000-0000-00000000aa01', 'admin@example.test', '00000000-0000-0000-0000-00000000aa01',
       made + interval '15 minutes', used, made
from (values
  ('old-used', now() - interval '401 days', now() - interval '401 days'),
  ('old-unused', now() - interval '401 days', null),
  ('kept', now() - interval '399 days', null),
  ('works-now', now(), null)) v (h, made, used);
select t.ok((t.run_job('apply-audit-retention-daily')).status = 'success', 'the daily job succeeds with it');
select t.ok(
  (select array_agg(token_hash order by token_hash) from public.admin_recovery_tokens) = array['kept', 'works-now'],
  'rows over 400 days old go, a younger one and a token that still works stay');
select t.ok(exists (select 1 from auth.users where id = '00000000-0000-0000-0000-00000000aa01'),
  'and the admin account is untouched');
do $$ begin raise notice 'ALL PASSED'; end $$;
