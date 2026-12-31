# Cyber Essentials & Cyber Essentials Plus — Audit

**Scope:** YourHealth Checkup web application (this repository) and its Lovable
Cloud / Supabase backend, accessed by admins and end-users over HTTPS.

**Boundary owner:** YOURHEALTH CHECKUP LTD.

**Hosting:** Lovable Cloud (Cloudflare Pages frontend, Supabase EU PostgreSQL +
Edge Functions backend, Resend for transactional email, Lovable AI Gateway for
model calls).

**Last reviewed:** 12 December 2026. See the "12 December security review"
section of `roadmap.md` for the security review findings and fixes.

**Requirements version:** Cyber Essentials v3.3 (in force from 27 April 2026,
Danzell question set).

**Status legend:** Met = baseline CE control satisfied · Met+ = exceeds CE+
requirements · Op = operational control, outside the repo · Gap = open work.

---

## 1. Firewalls and internet gateways

| Control                                                     | Status | Where / how                                                                                                                                                             |
| ----------------------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Boundary firewall on all internet-facing servers            | Met    | Cloudflare in front of Pages; Supabase managed perimeter.                                                                                                               |
| Default-deny inbound, explicit allow-list                   | Met    | Edge functions enforce per-function CORS; database access only via PostgREST/edge with JWT.                                                                             |
| Admin access not exposed to the open internet without MFA   | Met+   | `/admin/*` is noindex (`public/robots.txt`) and `has_role()` requires AAL2 (MFA-verified session) — see `supabase/migrations` and `src/components/auth/AdminRoute.tsx`. |
| Personal firewall on every user device with internet access | Op     | macOS/Windows built-in firewall on all admin endpoints (laptops, phones). Confirm enabled in MDM or device policy.                                                      |
| Unused services disabled                                    | Met    | Project ships only the edge functions in `supabase/functions/`. No SSH, no open DB ports — Supabase manages this.                                                       |
| Inbound rules reviewed                                      | Op     | Quarterly review of Cloudflare WAF rules and Supabase IP allow-lists.                                                                                                   |

---

## 2. Secure configuration

| Control                                  | Status | Where / how                                                                                                                                                                                                                                                                                                                                                                                                                |
| ---------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Remove or change default credentials     | Met    | No vendor defaults shipped. Supabase service-role key is rotated via Lovable secrets.                                                                                                                                                                                                                                                                                                                                      |
| Disable unnecessary user accounts        | Op     | Quarterly review of `user_roles` table; remove orphaned admin grants.                                                                                                                                                                                                                                                                                                                                                      |
| HTTP security headers                    | Met+   | Set on every response by `src/lib/security-headers.ts` (applied in `src/start.ts` and `src/server.ts`). The host reads no header file from this repository. As served live on 12 December 2026: `Strict-Transport-Security: max-age=31536000; includeSubDomains` (no preload), `X-Frame-Options: DENY`, X-Content-Type-Options nosniff, Referrer-Policy and a locked-down Permissions-Policy.                              |
| Content Security Policy                  | Met+   | `default-src 'self'`, `frame-ancestors 'none'`, and a `script-src` that uses a per-request nonce with no `'unsafe-inline'`. Admin pages get a policy with no third-party origin. Violation reports go to `supabase/functions/csp-report`.                                                                                                                                                                                  |
| TLS everywhere                           | Met+   | HTTPS only. HSTS is `max-age=31536000; includeSubDomains`, without preload.                                                                                                                                                                                                                                                                                                                                                |
| Auto-lock / idle timeout                 | Met+   | 30-min idle timeout (`src/hooks/useIdleSessionTimeout.ts`) plus a 12-hour absolute session cap.                                                                                                                                                                                                                                                                                                                            |
| Password policy (length + complexity)    | Met+   | 12-character minimum plus complexity (`src/lib/passwordValidation.ts`).                                                                                                                                                                                                                                                                                                                                                    |
| HaveIBeenPwned check                     | Met    | Leaked password protection is on in Supabase Auth, per the live auth settings on 12 December 2026. Crux Control re-checks it on demand through `check-leaked-password-protection`, which now probes through the admin API because public sign-up is off.                                                                                                                                                                   |
| Supabase leaked-password protection      | Met    | Leaked password protection is on in Supabase Auth, per the live auth settings on 12 December 2026. Crux Control re-checks it on demand through `check-leaked-password-protection`, which now probes through the admin API because public sign-up is off.                                                                                                                                                                   |
| MFA for privileged users                 | Met+   | `has_role()` denies admin unless `auth.jwt() ->> 'aal' = 'aal2'`. Admin recovery flow re-enrols MFA.                                                                                                                                                                                                                                                                                                                       |
| MFA available for all users              | Met+   | Supabase TOTP `auth.mfa.enroll()` available in the user dashboard.                                                                                                                                                                                                                                                                                                                                                         |
| Account lockout / brute-force protection | Met+   | Supabase Auth's native sign-in rate limits plus the browser lockout (`useAccountLockout`). `auth-throttle` was retired on 06/12/2026.                                                                                                                                                                                                                                                                                      |
| Default-deny database access             | Met+   | RLS enabled on every public table; `public.has_role()` is the only path to admin-only rows. Row-level audit logging on sensitive tables (`audit_logs`).                                                                                                                                                                                                                                                                    |
| Field-level encryption for PII           | Met+   | `validate_encrypted_fields()` trigger rejects plaintext `phone_number`, `emergency_contact_*`, `address_*`, `postal_code`, `date_of_birth`.                                                                                                                                                                                                                                                                                |
| Removable-media controls                 | Op     | Disable USB mass storage on admin laptops via MDM.                                                                                                                                                                                                                                                                                                                                                                         |
| Public self-registration                 | Met    | Closed 12 December 2026. Public sign-up and the GitHub provider were switched off by the owner in the Supabase dashboard; only the email provider is enabled. Verified by `GET /auth/v1/settings` (`disable_signup` true, external providers: email only) and a refused sign-up attempt (HTTP 422 `signup_disabled`). 0 GitHub identities, 3 auth users. The `/auth` page reads the same settings and offers sign-in only. |
| Server password and account policy       | Met    | Verified 12 December 2026 in Supabase Auth: leaked password protection on; minimum length 8 with lower case, upper case, digit and symbol required; secure email change on; secure password change on; current password required on change; email confirmation on; anonymous sign-ins off.                                                                                                                                 |
| CAPTCHA on sign-in                       | Op     | Open owner item: CAPTCHA is off in Supabase Auth.                                                                                                                                                                                                                                                                                                                                                                          |
| Manual identity linking                  | Op     | Open owner item: manual identity linking is on. No OAuth provider remains, so it can be switched off.                                                                                                                                                                                                                                                                                                                      |
| Magic links and email OTP                | Op     | Open owner item: both are on although the app never calls `signInWithOtp`. Switch off only after confirming password reset still works.                                                                                                                                                                                                                                                                                    |
| Email authentication (SPF, DKIM, DMARC)  | Gap    | No SPF record on the apex, no DKIM record found for Google Workspace or Resend, DMARC `p=none` with no reporting address. Action: owner to publish SPF and DKIM for both senders, then move DMARC to an enforcing policy with a reporting address.                                                                                                                                                                         |

---

## 3. Security update management

| Control                                               | Status | Where / how                                                                                                                                                                                                   |
| ----------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Licensed and supported software                       | Met    | All dependencies in `package.json` are current LTS / latest minor. Supabase + Lovable managed runtimes are always current.                                                                                    |
| Automatic updates enabled                             | Met+   | `.github/dependabot.yml` raises weekly PRs for the packages in `bun.lock` and for GitHub Actions. Edge function imports are pinned by hand.                                                                   |
| Critical and high-risk updates applied within 14 days | Op     | Team SLA. Track via the Dependabot dashboard; merge security PRs first.                                                                                                                                       |
| Dependency vulnerability scanning                     | Met+   | `.github/workflows/dependency-audit.yml` runs `bun audit --audit-level=high` on every pull request, on `main` and each Monday. It fails on a high or critical advisory and keeps the full report for 30 days. |
| Patch the OS / browsers on admin devices              | Op     | Auto-update on every device that logs into `/admin`. MDM policy required for CE+ assessor.                                                                                                                    |

---

## 4. User access control

| Control                                  | Status | Where / how                                                                                                                                       |
| ---------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unique account per user                  | Gap    | One admin account uses the shared support@ mailbox and the other a personal webmail address. Action: move each admin to a named business account. |
| Role-based access                        | Met+   | `public.user_roles` + `app_role` enum (`admin`, `moderator`, `user`). Never on `user_profiles`.                                                   |
| Admin accounts only used for admin tasks | Op     | Admins should hold a separate account from any general/test account. Document in starter pack.                                                    |
| Least privilege                          | Met+   | Every public table has explicit `GRANT` per role; `anon` is dropped wherever policies require `auth.uid()`.                                       |
| MFA on admin accounts                    | Met+   | Enforced server-side in `has_role()` (AAL2).                                                                                                      |
| MFA on every cloud service               | Op     | Under v3.3, MFA must be on for every cloud service that offers it, or the assessment fails. Services in use are listed below.                     |
| Revoke access on leave                   | Op     | Joiner/Mover/Leaver runbook: remove from `user_roles`, rotate any shared secrets, revoke OAuth tokens within 1 working day.                       |
| Audit trail of privileged actions        | Met+   | `role_audit_log` (role grants/revokes), `protected_call_log` (sensitive edge calls), `audit_logs` (data access).                                  |
| Password storage                         | Met    | Managed by Supabase Auth (bcrypt). No password reaches our code.                                                                                  |
| Session controls                         | Met+   | Idle (30 min) + absolute (12 h) timeouts; Supabase refresh-token rotation enabled.                                                                |

### Cloud services in use (MFA required on each)

| Service          | Status | Note                                                                       |
| ---------------- | ------ | -------------------------------------------------------------------------- |
| Supabase         | Op     | Owner to confirm MFA is on.                                                |
| Lovable          | Op     | Owner to confirm MFA is on.                                                |
| GitHub           | Op     | Owner to confirm MFA is on.                                                |
| Cloudflare       | Op     | Owner to confirm MFA is on.                                                |
| Google Workspace | Op     | Owner to confirm MFA is on.                                                |
| Resend           | Op     | Owner to confirm MFA is on.                                                |
| OpenAI           | Op     | Not used since 29/12/2026. Owner to close the account and delete its keys. |
| Apify            | Op     | Owner to confirm MFA is on.                                                |
| Grafana Cloud    | Op     | Owner to confirm MFA is on.                                                |
| Notion           | Op     | Owner to confirm MFA is on.                                                |
| Canva            | Op     | Owner to confirm MFA is on.                                                |
| Semrush          | Op     | Owner to confirm MFA is on.                                                |
| Metricool        | Op     | Owner to confirm MFA is on.                                                |
| Domain registrar | Op     | Owner to confirm MFA is on.                                                |

---

## 5. Malware protection

| Control                                 | Status | Where / how                                                                                                                                                                              |
| --------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Anti-malware on every device            | Op     | EDR (e.g. Defender for Business, CrowdStrike, SentinelOne) on all admin laptops. Required for CE+ assessor visit.                                                                        |
| Application allow-listing or sandboxing | Op     | macOS Gatekeeper / Windows SmartScreen enforced on admin endpoints.                                                                                                                      |
| Block known-bad downloads               | Op     | Browser-level protections + corporate DNS filtering recommended.                                                                                                                         |
| Server malware posture                  | N/A    | Managed Cloudflare Pages + Supabase runtimes; no user uploads executed server-side. User-uploaded files go to a private Storage bucket (`test-results`) with RLS and are never executed. |

---

## Extras that exceed CE+

- CSP reporting endpoint with rate limiting (`supabase/functions/csp-report`).
- Field-level encryption trigger that hard-fails plaintext PII writes.
- Rate limiting on every AI endpoint, counted in the database (`api_rate_limits`)
  so the limit holds across server instances. The homepage assistant uses the
  shared counter `public.rate_limit_hit` (10 requests a minute per IP, keyed by
  a keyed hash of the IP, never the raw IP) and fails closed if the counter is
  unavailable. The AI test finder (`ai-human-context`) is limited per IP and
  keys its rows by a keyed hash of the IP. Its daily windows are kept for 25
  hours and its per-minute rows for one hour. Signed-in
  AI endpoints are limited per user.
- Log retention: one row for each table in `audit_retention_policy`, applied
  daily by `apply_audit_retention()`. 30 days for function logs and browser
  security reports, 90 days for protected calls, 365 days for role changes, 400
  days for admin actions and data access. Only a migration can change a period.
- Trust Centre at `/trust` and a published `/.well-known/security.txt`.
- Automatic burst-denial alerts via `detect_protected_call_abuse()` trigger.
- Sanitisation triggers that scrub bearer tokens / API keys from any error
  message before storage (`sanitize_scraping_job_error`,
  `sanitize_protected_call_log`).

---

## Operational checklist (the CE+ questionnaire will ask)

1. Asset register — every device that accesses admin or production.
2. BYOD policy with the same controls as company devices.
3. Joiner / Mover / Leaver SOP with 1-working-day SLA.
4. Patch SLA: critical and high-risk updates within 14 days.
5. Backup + quarterly restore test for the Supabase project.
6. Incident response runbook with a named on-call contact.
7. Annual penetration test (recommended for CE+ Trustmark renewal).
8. Cyber liability insurance (bundled by IASME at certification).
9. Confirm MFA is on for every cloud service listed in section 4.
10. Confirm Cloudflare WAF managed rules are active and OWASP Core Rule Set is on.

---

## Where to look in the repo

- Headers / CSP: `src/lib/security-headers.ts`
- Auth context + session: `src/context/AuthContext.tsx`, `src/hooks/useIdleSessionTimeout.ts`
- Admin guard: `src/components/auth/AdminRoute.tsx`
- Password policy: `src/lib/passwordValidation.ts`
- MFA enrolment UI: `src/components/auth/MfaEnrollment.tsx`
- Brute-force protection: Supabase Auth rate limits (dashboard) and `src/hooks/useAccountLockout`; `auth-throttle` is an inert 410 stub
- CSP report sink: `supabase/functions/csp-report/index.ts`
- Role + audit: `public.user_roles`, `public.role_audit_log`, `public.audit_logs`
- Dependency hygiene: `.github/dependabot.yml`, `.github/workflows/dependency-audit.yml`, `scripts/check-secrets.sh`
- Public trust page: `src/pages/TrustCentrePage.tsx` (`/trust`)
- Security contact: `public/.well-known/security.txt`
