/**
 * The alert types security-alert-notify sends, for the Alert routing page.
 * Must match ROUTED_ALERT_TYPES in
 * supabase/functions/security-alert-notify/alerts.ts and
 * private.routed_alert_types() in the database (parity test beside this file).
 */
export const ALERT_TYPE_OPTIONS = [
  {
    value: "cron_failure",
    label: "Scheduled job failed",
    description:
      "A scheduled job ended with an error, never finished, did not start, or finished without doing its work. Jobs that fail within the same hour come in one email.",
  },
  {
    value: "rls_failure",
    label: "Access rule check failed",
    description:
      "The 15-minute security scan or the backup restore test found a table or a file store open to everyone.",
  },
  {
    value: "backup_restore_failure",
    label: "Backup restore failed",
    description: "The quarterly backup restore test did not complete.",
  },
  {
    value: "system_down",
    label: "System stopped working",
    description:
      "The public site, a listing page, a provider's price sync, an AI feature or an AI OS plugin stopped working.",
  },
  {
    value: "system_recovered",
    label: "Working again",
    description: "Something reported in an earlier email works again.",
  },
  {
    value: "soc_incident_opened",
    label: "Security incident opened",
    description:
      "SOC watch opened a critical or high incident, or an open one became critical or high. Later signals for the same incident do not email again.",
  },
] as const;

export type SentAlertType = (typeof ALERT_TYPE_OPTIONS)[number]["value"];

/** A new recipient receives every alert that is sent. */
export const DEFAULT_ALERT_TYPES: SentAlertType[] = ALERT_TYPE_OPTIONS.map(
  (option) => option.value,
);

export const RETIRED_ALERT_LABEL = "no longer sent";

export function isSentAlertType(value: string): value is SentAlertType {
  return ALERT_TYPE_OPTIONS.some((option) => option.value === value);
}

/**
 * Stored types that are no longer offered, in stored order and once each.
 * They stay on the recipient until an admin removes them.
 */
export function retiredAlertTypes(stored: readonly string[] | null): string[] {
  return [...new Set(stored ?? [])].filter((type) => !isSentAlertType(type));
}

/**
 * Emails recorded with the alerts that are not routed by type: a test goes to
 * one chosen recipient, a recovery token to the admin it was issued for.
 */
const DIRECT_EMAIL_LABELS: Record<string, string> = {
  test_alert: "Test alert",
  admin_recovery: "Admin recovery token",
};

/** The label of a sent type, or the stored value when it is not one. */
export function alertTypeLabel(type: string): string {
  return (
    ALERT_TYPE_OPTIONS.find((option) => option.value === type)?.label ??
    DIRECT_EMAIL_LABELS[type] ??
    type
  );
}

/** Sent types that no enabled recipient receives: nobody is told about them. */
export function unroutedAlertTypes(
  recipients: readonly { enabled: boolean; alert_types: string[] | null }[],
): SentAlertType[] {
  const received = new Set(
    recipients
      .filter((recipient) => recipient.enabled)
      .flatMap((recipient) => recipient.alert_types ?? []),
  );
  return DEFAULT_ALERT_TYPES.filter((type) => !received.has(type));
}
