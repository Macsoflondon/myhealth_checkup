import type { AlertRow } from "@/api/supabase/alerts.api";
import { EmptyState, StatusPill, type StatusTone } from "@/components/os/ui";
import { ConfirmButton } from "@/components/control/confirm-button";
import { useAcknowledgeAlert, useReopenAlert } from "@/hooks/os/use-alerts";
import { alertSubject, alertWords, countsTests } from "@/lib/admin/alert-words";
import { formatDateTimeYear } from "@/lib/os/format";

const TONE: Record<string, StatusTone> = {
  critical: "error",
  high: "error",
  warning: "warn",
  medium: "warn",
};

/**
 * Alerts, newest first. An open one can be acknowledged and an acknowledged
 * one reopened. Both ask first, and the database records who did it.
 */
export function AlertList({
  alerts,
  emptyTitle,
}: {
  alerts: readonly AlertRow[];
  emptyTitle: string;
}) {
  const acknowledge = useAcknowledgeAlert();
  const reopen = useReopenAlert();
  if (alerts.length === 0) return <EmptyState title={emptyTitle} />;
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {alerts.map((alert) => (
        <li
          key={alert.id}
          className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between"
        >
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill tone={TONE[alert.severity] ?? "idle"}>
                {alert.severity}
              </StatusPill>
              <span className="text-sm font-medium">
                {alertWords(alert.alert_type)}
              </span>
              <span className="text-xs text-muted-foreground">
                {alertSubject(alert.provider_id)},{" "}
                {formatDateTimeYear(alert.created_at)}
              </span>
            </div>
            <p className="break-words text-sm">{alert.message}</p>
            {countsTests(alert.alert_type) && alert.expected_min !== null && (
              <p className="text-xs text-muted-foreground">
                {alert.current_count ?? "–"} listed now,{" "}
                {alert.previous_count ?? "–"} before, at least{" "}
                {alert.expected_min} expected
              </p>
            )}
          </div>
          {alert.acknowledged ? (
            <ConfirmButton
              size="sm"
              variant="outline"
              className="h-10 shrink-0 self-start"
              title="Reopen this alert?"
              description="It returns to the open list. The change log records that you reopened it."
              confirmLabel="Reopen"
              pending={reopen.isPending && reopen.variables === alert.id}
              onConfirm={() => reopen.mutate(alert.id)}
            >
              Reopen
            </ConfirmButton>
          ) : (
            <ConfirmButton
              size="sm"
              variant="outline"
              className="h-10 shrink-0 self-start"
              title="Acknowledge this alert?"
              description="It is marked as seen by you and leaves the open list. Press Undo in the message that follows to reopen it."
              confirmLabel="Acknowledge"
              pending={
                acknowledge.isPending && acknowledge.variables === alert.id
              }
              onConfirm={() => acknowledge.mutate(alert.id)}
            >
              Acknowledge
            </ConfirmButton>
          )}
        </li>
      ))}
    </ul>
  );
}
