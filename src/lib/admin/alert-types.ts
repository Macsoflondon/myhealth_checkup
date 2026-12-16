/**
 * The alert types security-alert-notify sends, for the Alert routing page.
 * Must match ROUTED_ALERT_TYPES in
 * supabase/functions/security-alert-notify/alerts.ts (parity test beside this file).
 */
export const ALERT_TYPE_OPTIONS = [
  {
    value: "cron_failure",
    label: "Scheduled job failed",
    description:
      "Covers every scheduled job. A database job checks all of them every 10 minutes and emails one alert per failing job at most every six hours, in addition to the existing alert for logged job runs.",
  },
  {
    value: "rls_failure",
    label: "Access rule check failed",
    description: "The backup restore test found a table without its access rules.",
  },
  {
    value: "backup_restore_failure",
    label: "Backup restore failed",
    description: "The quarterly backup restore test did not complete.",
  },
  {
    value: "system_down",
    label: "System stopped responding",
    description: "The 10-minute health check found a system down, with a reminder after 24 hours.",
  },
  {
    value: "system_recovered",
    label: "System recovered",
    description: "A system reported as down is working again.",
  },
  {
    value: "soc_incident_opened",
    label: "Security incident opened",
    description:
      "SOC watch opened a new critical or high incident. Later signals for the same incident do not email again.",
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
