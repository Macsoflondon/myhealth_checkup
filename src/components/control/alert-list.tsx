import type { AlertRow } from "@/api/supabase/alerts.api";
import { EmptyState, StatusPill, type StatusTone } from "@/components/os/ui";
import { ConfirmButton } from "@/components/control/confirm-button";
import { useAcknowledgeAlert } from "@/hooks/os/use-alerts";
import { formatDateTimeYear, providerName } from "@/lib/os/format";

const TONE: Record<string, StatusTone> = {
  critical: "error",
  high: "error",
  warning: "warn",
  medium: "warn",
};

/** Alerts, newest first, with a button to acknowledge each open one. */
export function AlertList({
  alerts,
  emptyTitle,
}: {
  alerts: readonly AlertRow[];
  emptyTitle: string;
}) {
  const acknowledge = useAcknowledgeAlert();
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
                {alert.alert_type.replace(/_/g, " ")}
              </span>
              <span className="text-xs text-muted-foreground">
                {providerName(alert.provider_id)},{" "}
                {formatDateTimeYear(alert.created_at)}
              </span>
            </div>
            <p className="break-words text-sm">{alert.message}</p>
            {alert.expected_min !== null && (
              <p className="text-xs text-muted-foreground">
                {alert.current_count ?? "–"} listed now,{" "}
                {alert.previous_count ?? "–"} before, at least{" "}
                {alert.expected_min} expected
              </p>
            )}
          </div>
          {!alert.acknowledged && (
            <ConfirmButton
              size="sm"
              variant="outline"
              className="h-10 shrink-0 self-start"
              title="Acknowledge this alert?"
              description="It is marked as seen by you and leaves the open list. This cannot be undone here."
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
