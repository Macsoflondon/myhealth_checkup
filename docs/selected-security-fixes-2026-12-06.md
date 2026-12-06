# Selected security fixes — 06/12/2026

## Implemented and deployed

- Apify webhook imports require a server-recorded scrape run matching provider, dataset and Apify run ID before any dataset fetch or database writes, including failure-event writes.
- Manual Apify recovery requires exactly one dispatcher-created run for that provider/dataset; unknown, ambiguous and cross-provider imports fail closed.
- Recovery issuance, denied issuance, invalid redemption and successful redemption no longer log network addresses. The existing restricted token redemption audit field is preserved.
- Deployed `apify-ingest`, `sync-apify-data` and `admin-recovery`; missing/invalid live credentials returned 401 on all three. No valid production dataset replay or password reset was performed.
- Seven selected findings marked fixed using the security finding tool. No findings ignored or unrelated findings changed.

## Verification

- App unit suite: 1,380 tests passed across 140 files.
- Focused Deno suite: 12 passed, including the two actual import handlers with simulated authorised/unbound runs and all four recovery paths with simulated accounts.
- Changed-code lint and `git diff --check` passed.
- Automatic app compilation remains blocked by an existing unrelated nullable-JSON error at `src/api/supabase/socIncidents.api.ts:37`. That file is outside the selected findings and was not changed.
- No browser UI change; tests exercise the deployed function handlers. Production authenticated success flows remain unverified; no real recovery account or catalogue dataset was altered by validation.

## Five database findings — still active

Read-only production policy inspection confirms AAL2 SELECT restrictions are missing on `uploaded_test_results`, `biomarker_readings`, `audit_logs` and `admin_activity_log`. Retention rows remain writable by application administrators.

`docs/selected-security-review.sql` is an **unapplied review draft**, not a migration. It adds four restrictive MFA-read policies while preserving ownership/admin policies and revokes application writes to retention settings. Claude must review, apply and verify AAL1/AAL2 isolation plus scheduled cleanup before these five findings can be marked fixed. No database setting, policy, grant, function or cron was changed here; health-record activation flags remain unchanged.

## Two sign-in findings — still active

`auth-throttle` records caller-claimed failures in an email-plus-network bucket and returns its derived state. A caller on the same shared network can poison that bucket and observe its attempt state. Removing only the numeric `remaining` field would not fix the state leak or shared-network blocking.

Proposed change requiring owner confirmation: retire the application's caller-reported shared-network throttle and stop its client calls, retaining Supabase Auth's native sign-in controls and the existing local lockout. This changes sign-in protection behaviour; no partial fix or silent retirement was made. Alternatively, design a verified, session-isolated mechanism after agreeing its tradeoffs.

No site publication or database/cron changes were performed.

## Update, later on 06/12/2026

- Owner asked for all findings to be fixed. `auth-throttle` is now an inert HTTP 410 stub and the sign-in page no longer calls it; Supabase Auth's native limits and the local lockout remain.
- The database draft moved to `supabase/migrations/20261206073000_mfa_read_gates_and_retention_lockdown.sql` (not applied). Member tables now require the second step only for members who have set it up, through `public.current_user_has_verified_mfa()`, because `authenticated` cannot read `auth.mfa_factors` here.
