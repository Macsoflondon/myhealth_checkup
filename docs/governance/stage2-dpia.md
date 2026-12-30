1. Stage 2 Data Protection Impact Assessment (DPIA)

Reference: DPIA-MHC-2026-STAGE2  
Controller: YOURHEALTH CHECKUP LTD (ICO: ZC202547, Company No: 16589056)  
Lead Reviewer: Nathanial Smith (Founder / Caldicott & Privacy Lead)  
Status: Approved by Nathanial Smith on 29/11/2026 (owner sign-off in chat). Technical claims still require verification before activation.

---

1.1 Nature, Scope, Context and Purpose

- Nature: Collection, encrypted cloud storage, document intelligence (OCR/parsing), biomarker normalisation, longitudinal trend visualisations, and practitioner review of diagnostic test results.
- Scope: UK adult members (18+) who register an account and choose to upload laboratory test reports (PDF/images), enter manual biomarker readings, or connect provider test records.
- Context: Transition from an anonymous comparison platform (Stage 1) to an authenticated personal health record (Stage 2). Special category health data is processed solely within authenticated boundaries.
- Purpose:
  1. Personal health record aggregation (consolidating multi-provider blood and diagnostic tests).
  2. Longitudinal biomarker tracking over time against verified laboratory reference ranges.
  3. Patient-verified document ingestion (AI/OCR extraction creates a temporary draft only; user must confirm or correct before an observation is trusted).
  4. Clinician-led review notes and structured sharing (future stage 2/3 progression).

---

1.2 Necessity and Proportionality

- Data Minimisation: Only fields present on the diagnostic report (biomarker name, value, unit, reference range, specimen, laboratory, collection date) and account identifiers (`auth.uid()`) are stored. No secondary behavioral profiling.
- Storage Limitation: Users retain an immediate "Delete" action on any individual observation or file, and an account-level purge that hard-deletes all associated database rows and raw storage objects in the private `test-results` bucket.
- Zero Advertising Leakage: Marketing pixels, Google Tag Manager, affiliate network scripts, and Cookiebot are strictly excluded from authenticated account and portal routes (`/account/*`, `/portal/*`, `/control/*`).

---

1.3 Risk Assessment and Mitigations

| Identified Risk                                                | Inherent Risk | Technical & Organisational Mitigations                                                                                                                                                                                                         | Residual Risk |
| -------------------------------------------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| Unauthorised access to raw test PDFs/images                    | High          | Private Supabase storage bucket (`test-results`) with restrictive RLS policies enforcing `auth.uid() = (storage.foldername(name))[1]`. Documents accessible only via short-lived signed URLs (15-minute expiry).                               | Low           |
| Cross-tenant health record exposure                            | Very High     | Strict Row-Level Security (RLS) across `health_profiles`, `source_documents`, `test_results`, `biomarker_readings`, `user_health_data`. All SELECT/UPDATE/DELETE queries gated by `auth.uid() = user_id`.                                      | Low           |
| Inaccurate OCR/AI extraction leading to false clinical records | High          | Deterministic verification loop: AI/OCR creates `extraction_items` in a `draft` state only. Drafts cannot become trusted longitudinal observations until the user explicitly confirms or edits the values.                                     | Low           |
| Third-party LLM data retention / training                      | High          | Any LLM/OCR endpoint used for document parsing operates under commercial zero-data-retention (ZDR) agreements. Direct patient identifiers (name, address, NHS number) are scrubbed before inference.                                           | Low           |
| Admin overreach / privilege escalation                         | Medium        | Admin access to user health tables blocked by RLS policies; administrative tools operate through audited RPCs with MFA verification (AAL2). Platform staff cannot browse user medical records without an explicit, time-bounded support token. | Low           |

---

2. UK GDPR Lawful Basis & Special Category Conditions

2.1 Article 6 Lawful Bases (General Personal Data)

1. Article 6(1)(a) – Consent:
   - Storing diagnostic records, biomarker readings, and health profile details.
   - Running document parsing (OCR) on uploaded laboratory sheets.
   - Longitudinal trend graphs and notification reminders.
2. Article 6(1)(b) – Contract:
   - Account registration, identity management, authentication sessions, and servicing member dashboard access.
3. Article 6(1)(f) – Legitimate Interests:
   - Infrastructure integrity, IP rate-limiting for brute-force protection, audit logs (`audit_logs`), and SOC security monitoring.
4. Article 6(1)(d) – Vital Interests (Safety Escalation):
   - If a laboratory report reveals a life-critical, acute abnormal result during verified clinical review, clinician contact or emergency advice pathway operates as a non-derogable duty of care.

2.2 Article 9 Special Category Conditions (Health Data)

1. Article 9(2)(a) – Explicit Consent:
   - Primary condition for Stage 2. Must be freely given, specific, informed, and unambiguous.
   - Captured via dedicated, unticked checkboxes before the first upload or data entry:
     `[ ]` I explicitly consent to YourHealth Checkup storing my test results, biomarker values, and laboratory reports in my private account.*
     `[ ]` I explicitly consent to automated extraction and trend analysis across my saved results.*
2. Article 9(2)(h) & DPA 2018 Schedule 1, Part 1, Paragraph 2 – Health or Social Care:
   - Applies when registered healthcare practitioners (GMC/NMC registered clinicians) review verified records or prepare clinical follow-up notes for the user.
3. Article 9(2)(c) – Vital Interests:
   - Emergency safety fallback if patient is physically or legally incapable of giving consent in life-threatening scenarios.

---

3. Privacy Policy Update (Health Records & Portal)

Replace Section 2 (Test results and readings), Section 4, Section 5, and insert the dedicated Health Records section into `src/components/compliance/PrivacyPolicy.tsx`:

```tsx
/* --- Updated Excerpts for PrivacyPolicy.tsx --- */

// Under Section 2: Data We Collect
<div>
  <h3 className="font-medium mb-2">Test results and health records (Stage 2):</h3>
  <p className="text-brand-navy text-sm leading-relaxed">
    When you choose to use the personal health portal, we collect and store:
    laboratory report files (PDFs and images you upload), extracted biomarker
    values (e.g. ferritin, HbA1c, lipid profiles), reference ranges, units,
    sample collection dates, testing laboratory names, and optional health goal
    or symptom logs you choose to provide.
  </p>
</div>

// Under Section 4: Lawful Basis for Processing
<div className="flex items-start gap-3">
  <div className="w-2 h-2 bg-health-600 rounded-full mt-2"></div>
  <p className="text-brand-navy">
    <strong>Explicit Consent (UK GDPR Article 6(1)(a) & Article 9(2)(a)):</strong> For
    storing your diagnostic results, parsing laboratory documents, calculating longitudinal
    biomarker trends, and generating member health insights. You can withdraw your
    consent at any time by deleting your records or closing your account.
  </p>
</div>

// Section 5: Special Category Health Data
<Card className="p-6">
  <h2 className="text-xl font-semibold mb-4">5. Special Category Health Data</h2>
  <p className="text-brand-navy mb-4 leading-relaxed">
    Your blood test results, biomarker readings, and health profiles constitute
    special category data under the UK GDPR. We process this data strictly on
    the basis of your <strong>explicit consent</strong>.
  </p>
  <ul className="space-y-2 text-brand-navy text-sm list-disc pl-5">
    <li>
      <strong>Zero Marketing Use:</strong> Your health records and biomarker data
      are never shared with advertising platforms, data brokers, or marketing networks.
    </li>
    <li>
      <strong>Strict Tenant Isolation:</strong> Every record and uploaded file is
      isolated by database-level Row-Level Security (RLS) tied to your private account.
    </li>
    <li>
      <strong>Human Verification:</strong> Automated document extraction produces a
      draft record only. You review and confirm all readings before they are added
      to your longitudinal health timeline.
    </li>
    <li>
      <strong>Right to Erasure:</strong> Deleting a test result permanently deletes
      both the biomarker data and the source document from our secure UK storage.
    </li>
  </ul>
</Card>

// Under Section 7: Data Storage and Security
<div className="space-y-3">
  <p className="text-brand-navy">
    All health records and uploaded files are stored in encrypted form (AES-256 at rest,
    TLS 1.3 in transit) within UK/EU sovereign data centres managed by Supabase/AWS.
    Access to raw documents uses short-lived, cryptographically signed URLs that expire
    after 15 minutes.
  </p>
</div>
```

---

4. Stage 2 Migration Plan

Once you confirm the DPIA and policy text above, the database transition will be prepared as an additive migration file under `supabase/migrations/` for Claude to apply:

1. `public.personal_health_records_enabled()`:
   - Updated to return `true`.
2. Triggers:
   - Drop the Stage 1 restrictive blocking trigger (`private.block_personal_health_records`) across `uploaded_test_results`, `biomarker_readings`, `user_health_data`, `user_health_scores`, `health_queries`, `test_results`, `source_documents`, `health_profiles`.
3. Storage Policies:
   - Drop Stage 1 restrictive `Stage 1: no new test result files` and replace with per-user RLS policies on the `test-results` bucket (`(auth.uid())::text = (storage.foldername(name))[1]`).
4. Consent Audit Table:
   - Verify `consent_records` captures explicit consent timestamp, policy version, and user ID before records can be inserted.
5. Site & Edge Constants:
   - Flip `PERSONAL_HEALTH_RECORDS_ENABLED = true` in frontend and edge functions in tandem.

---

Do you approve this DPIA, lawful basis mapping, and Privacy Policy update so we can proceed with writing the migration file and consent interface?
