# Stage 2 activation hand-off

Status: draft only, 29/11/2026. No migration applied, application flags changed or site published.

## Correction to the earlier response

The preceding DPIA/privacy text was not a completed or verified assessment. It incorrectly presented UK storage, zero-data-retention processor agreements, a 15-minute document URL lifetime, exclusion of tracking from all account pages, complete deletion and low residual risk as established facts. These require evidence. It also assigned the founder a privacy/Caldicott role without confirmation. Do not adopt or publish those assertions.

The proposed vital-interests basis is not a general emergency or duty-of-care exemption. Article 9(2)(c) has specific incapacity conditions; Article 9(2)(h) requires a qualifying healthcare purpose and confidentiality safeguards. Obtain a documented purpose-by-purpose legal assessment before relying on either. Consent withdrawal must be independently accessible, not limited to account deletion.

## What was verified

- The live definition of `public.personal_health_records_enabled()` returns false.
- `src/lib/personal-health-records.ts` remains false; existing Stage 1 tests cover the site and named Edge history gates.
- The live `test_results` policies permit admin inserts and admin/moderator updates, but have no member-delete policy. This is not an owner-only write model.
- The live `source_documents` policies permit owner insert/read through a health-profile ownership helper, but provide no member-delete policy.
- `user_consents` contains consent type, given/withdrawn state, timestamps and version fields. The presence of the table does not prove that uploads or scores enforce explicit consent.

## Draft SQL

`docs/stage2-personal-health-records-review.sql` is outside the managed migrations directory and must not be treated as an approved migration. Project rules reserve production migration application for Claude; the environment also reserves migration-directory writes for its migration tool, which would apply SQL. Neither was used.

The draft adds restrictive member ownership boundaries, missing member-delete policies and a result-file folder boundary. It preserves the original Stage 1 triggers/storage gates and enables their existing setting only at the end of a transaction. An operator acknowledgement guards accidental execution; it is not evidence of legal approval and not a substitute for member consent.

Deletion policies allow deletion requests; they do not implement linked row/file cleanup, reference checks, backup expiry or clinical retention. Review foreign keys and provenance before implementing cascading deletion. Privileged service-role operations bypass RLS: owner-only browser policies alone cannot secure those paths. Review related-result foreign keys to reject attachments to another member's report.

## Required before applying or enabling

1. Complete and approve the DPIA and lawful-basis record with actual processor contracts, storage/transfer locations, retention/deletion rules, breach handling and residual risks; resolve the Phase 0 exit blockers.
2. Publish accurate privacy information and implement unticked, versioned, purpose-specific consent for storage, AI processing and any later sharing, with withdrawal. Enforce consent server-side/database-side, including privileged writes. Do not automatically restore stored AI query history.
3. Review grants, RLS, triggers, foreign keys, RPCs, storage paths and service-role callers against the current live schema. Snapshot existing permissions for full rollback.
4. On a disposable database, test members A/B: own save/read/delete succeeds; anonymous and cross-member operations fail; ownership changes and cross-member report links fail; absent/withdrawn consent blocks writes; existing View/Delete works; rollback blocks writes again. Confirm source-document and related-observation deletion semantics.
5. Verify uploads create source evidence and untrusted drafts; user verification and deterministic validation precede trusted persistence. Verify health-score provenance, consent and non-diagnostic presentation before enabling scores.
6. Claude prepares/applies the final migration after these checks. Coordinate the site and Edge flags, then verify the signed-in upload/read/delete and score flows end to end. Publishing requires separate permission.

The requested upload/score launch remains blocked; a database boolean alone cannot safely complete it.

## Governance status (29/11/2026)

- DPIA DPIA-MHC-2026-STAGE2 approved by the owner; stored at `docs/governance/stage2-dpia.md`.
- Still open before activation: verify the DPIA's technical claims against live config (Cookiebot/pixel exclusion on account routes, 15-minute signed URLs, account purge, extraction draft flow), end-to-end consent enforcement, Claude applying the reviewed migration, and two-member acceptance tests.

## DPIA verification (29/11/2026)

| DPIA claim                                                                 | Status                                                                                                                                                                                                                                |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| File links expire after 15 minutes                                         | Fixed: `SIGNED_URL_EXPIRY` 3600 → 900 in `src/api/supabase/healthData.api.ts`                                                                                                                                                         |
| Cookiebot/pixels/analytics excluded from `/account`, `/portal`, `/control` | Done 29/11/2026: `isTrackingFreePath` excludes `/account`, `/portal`, `/dashboard`, `/health-dashboard`, `/profile`, `/admin`, `/control` from Cookiebot (script, CSP), `trackEvent` and web-vitals RUM; browser-checked on `/portal` |
| Account-level purge of rows and files                                      | Gap: no account deletion path exists in app or functions                                                                                                                                                                              |
| Extraction drafts (`extraction_items`) before trusted observations         | Gap: no extraction tables or code exist                                                                                                                                                                                               |
| Consent enforced per step                                                  | Gap: `user_consents` is not read by any app code                                                                                                                                                                                      |
