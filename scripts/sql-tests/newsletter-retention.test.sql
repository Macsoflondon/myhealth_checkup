-- Sign-ups nobody confirmed (migration 20270101160200), deleted by the real
-- daily job. Run by run-db-housekeeping.sh after its own checks.
\set ON_ERROR_STOP 1
insert into public.newsletter_subscribers (email, status, confirm_links, confirm_expires_at, created_at) values
  ('old-pending@example.test', 'pending', jsonb_build_object(repeat('a', 64), now() - interval '31 days'), now() - interval '31 days', now() - interval '38 days'),
  ('late-pending@example.test', 'pending', jsonb_build_object(repeat('b', 64), now() - interval '29 days'), now() - interval '29 days', now() - interval '36 days'),
  ('new-pending@example.test', 'pending', jsonb_build_object(repeat('c', 64), now() + interval '7 days'), now() + interval '7 days', now()),
  -- An active person whose address was typed into the form again, long ago.
  ('active-with-link@example.test', 'active', jsonb_build_object(repeat('d', 64), now() - interval '400 days'), now() - interval '400 days', now() - interval '900 days'),
  ('left@example.test', 'unsubscribed', jsonb_build_object(repeat('e', 64), now() - interval '400 days'), now() - interval '400 days', now() - interval '900 days');

select t.ok(
  (select array_agg(split_part(email, '@', 1) order by email) from public.newsletter_subscribers
   where pending_expired_at is not null) = array['late-pending', 'new-pending', 'old-pending'],
  'only a pending address has the date the job reads');
select t.ok(
  t.refusal($$update public.newsletter_subscribers set pending_expired_at = now()$$) like '%pending_expired_at%',
  'nobody can set that date by hand');

select t.ok((t.run_job('apply-audit-retention-daily')).status = 'success', 'the daily job accepts the rule');
select t.ok(
  (select array_agg(split_part(email, '@', 1) order by email) from public.newsletter_subscribers) =
  array['active-with-link', 'first', 'late-pending', 'left', 'new-pending', 'second'],
  'only the sign-up 31 days past its link is gone; 29 days, a live link, active and unsubscribed stay');

-- A person who confirms at last is out of the job's reach.
update public.newsletter_subscribers set status = 'active', confirm_links = '{}', confirm_expires_at = null
where email = 'late-pending@example.test';
select t.ok(
  (select pending_expired_at is null from public.newsletter_subscribers where email = 'late-pending@example.test'),
  'a confirmed address loses the date');
do $$ begin raise notice 'ALL PASSED'; end $$;
