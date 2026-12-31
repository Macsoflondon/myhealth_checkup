-- Admin recovery tokens are deleted after 400 days.
-- (Review pass 1 of 31/12/2026.)
--
-- Why: public.admin_recovery_tokens had no retention rule. Each row holds an
-- admin's email address and the network a token was redeemed from, and stayed
-- for good. The change log and the audit log, which hold the same kind of
-- record, are kept 400 days.
--
-- What it does: adds one row to public.audit_retention_policy. The daily job
-- (apply_audit_retention, 20261231224515) then deletes a token row 400 days
-- after it was made. No table points at this one, so no other row is reached.
--
-- A token that still works is never deleted: it lives 15 minutes
-- (TOKEN_TTL_MINUTES in supabase/functions/admin-recovery/index.ts).
--
-- redeemed_ip: from this release admin-recovery stores the keyed hash the call
-- log uses (64 hex characters), not the address. The comment says so.
--
-- LIVE DATA. The table held 0 rows on 31/12/2026. The first run deletes none.
--
-- Undo:
--   delete from public.audit_retention_policy where source = 'admin_recovery_tokens';
--   comment on column public.admin_recovery_tokens.redeemed_ip is null;
-- Tests: scripts/sql-tests/run-db-housekeeping.sh

insert into public.audit_retention_policy as p (source, time_column, retention_days, notes) values
  ('admin_recovery_tokens', 'created_at', 400,
   'Admin recovery tokens, by hash. One works for 15 minutes')
on conflict (source) do update
  set time_column = excluded.time_column, retention_days = excluded.retention_days,
      notes = excluded.notes, updated_at = now()
  where (p.time_column, p.retention_days, p.notes)
    is distinct from (excluded.time_column, excluded.retention_days, excluded.notes);

comment on column public.admin_recovery_tokens.redeemed_ip is
  'Keyed hash of the network the token was redeemed from, as in protected_call_log.ip_address. Never an address. Null when not known or not redeemed.';
