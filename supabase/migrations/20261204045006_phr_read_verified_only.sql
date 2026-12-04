-- My Health Record, migration A5b: released reads show verified values only.
--
-- WHY
--   The scenario test for A1 to A8 (scripts/sql-tests/phr-record.test.sql)
--   found that a released report exposed every observation on it, including
--   the 'rejected' row a user correction supersedes. A chart would then show
--   both the misread value and the correction. The read policy now returns
--   only 'confirmed' and 'corrected' observations on released reports, so the
--   rule is enforced in the database rather than in each page.
--
-- ROLLBACK
--   Recreate the policy without the verification_status condition.

drop policy if exists "observations owner read released" on public.observations;
create policy "observations owner read released" on public.observations
  for select to authenticated
  using (
    private.owns_health_profile(health_profile_id)
    and verification_status in ('confirmed', 'corrected')
    and exists (
      select 1 from public.diagnostic_reports r
      where r.id = observations.diagnostic_report_id
        and r.status = 'released'
    )
  );
