import { AlertDeliveriesCard } from "@/components/admin/alert-deliveries-card";
import { useAlertTotals } from "@/hooks/os/use-alerts";
import { formatInt } from "@/lib/os/format";
import { PagedAlerts } from "../paged-alerts";
import { ReadState } from "../read-state";
import { SectionShell, StatCard } from "../SectionShell";

export default function NotificationsSection() {
  const totals = useAlertTotals();
  return (
    <SectionShell title="Notification centre">
      <div className="space-y-6">
        <ReadState query={totals} what="The alert totals" rows={2}>
          {({ openTotal, urgentTotal }) => (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              <StatCard
                label="Open alerts"
                value={formatInt(openTotal)}
                tone={openTotal > 0 ? "warn" : "good"}
                hint="Nobody has acknowledged them yet"
              />
              <StatCard
                label="Critical or high"
                value={formatInt(urgentTotal)}
                tone={urgentTotal > 0 ? "bad" : "good"}
                hint="Of the open alerts"
              />
            </div>
          )}
        </ReadState>
        <section aria-label="Open alerts" className="space-y-2">
          <h2 className="text-sm font-semibold">Open alerts</h2>
          <PagedAlerts acknowledged={false} emptyTitle="No alert is open" />
        </section>
        <details>
          <summary className="cursor-pointer py-2 text-sm font-semibold">
            Acknowledged alerts, newest first
          </summary>
          <PagedAlerts
            acknowledged
            emptyTitle="No alert has been acknowledged"
          />
        </details>
        <AlertDeliveriesCard />
      </div>
    </SectionShell>
  );
}
