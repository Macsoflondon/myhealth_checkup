-- A newsletter sign-up nobody confirmed is deleted (LEAD-19).
--
-- Since 20270102130521 a sign-up is stored as pending until the link in the
-- email is pressed. The link works for 7 days. Nothing removed the row after
-- that, so an address someone typed, perhaps not their own, stayed for good.
--
-- The daily retention job (apply_audit_retention, 20270102130515) deletes by
-- the age of one date column and knows nothing of a row's status. So the
-- table gains a date that only a pending row has: pending_expired_at is the
-- end of its newest link while the status is pending, and empty for an active
-- or unsubscribed address, whose rows the job then never touches. The database
-- works it out, so no code can set it wrongly.
--
-- The rule: 30 days after the link ran out, the shortest period a rule may
-- have. A new sign-up for the address gives a new link and starts it again.
--
-- LIVE DATA. On 31/12/2026 the table holds 2 rows, both active. Both get an
-- empty value, and the first run deletes nothing. The table is rewritten once,
-- which takes no time at that size. updated_at does not change.
--
-- Undo:
--   delete from public.audit_retention_policy where source = 'newsletter_subscribers';
--   alter table public.newsletter_subscribers drop column pending_expired_at;
-- In that order: a rule that names a missing column stops the whole job.

alter table public.newsletter_subscribers
  add column if not exists pending_expired_at timestamptz
  generated always as (case when status = 'pending' then confirm_expires_at end) stored;

comment on column public.newsletter_subscribers.pending_expired_at is
  'When the newest confirmation link of a pending address runs out. Empty for an active or unsubscribed address. The daily retention job deletes a row 30 days after this date.';

insert into public.audit_retention_policy as p (source, time_column, retention_days, notes) values
  ('newsletter_subscribers', 'pending_expired_at', 30,
   'Sign-ups nobody confirmed. Active and unsubscribed addresses have no such date and stay')
on conflict (source) do update
  set time_column = excluded.time_column, retention_days = excluded.retention_days,
      notes = excluded.notes, updated_at = now()
  where (p.time_column, p.retention_days, p.notes)
    is distinct from (excluded.time_column, excluded.retention_days, excluded.notes);
