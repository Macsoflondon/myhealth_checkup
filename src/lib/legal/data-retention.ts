/**
 * How long the clean-up jobs in the database keep personal data. The privacy
 * policy reads the periods from here, and policy-pages.test.tsx compares each
 * one with the scheduled job in supabase/migrations. Add a kind of data here
 * only when a job deletes it; where none does, the policy says so.
 */
export const RETENTION = {
  bookingClicks: { months: 24, job: "affiliate-clicks-retention" },
  pageSpeed: { days: 90, source: "web_vitals" },
  blockedScripts: { days: 30, job: "cleanup-csp-reports-weekly" },
  functionCalls: { days: 30, job: "cleanup-edge-function-logs-weekly" },
  protectedCalls: { days: 90, source: "protected_call_log" },
  roleChanges: { days: 365, source: "role_audit_log" },
  auditRecords: { days: 400, source: "audit_logs" },
} as const;
