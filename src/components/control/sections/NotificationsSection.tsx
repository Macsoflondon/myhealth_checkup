import { AlertDeliveriesCard } from "@/components/admin/alert-deliveries-card";
import { useAlerts } from "@/hooks/os/use-alerts";
import { formatInt } from "@/lib/os/format";
import { AlertList } from "../alert-list";
import { ReadState } from "../read-state";
import { SectionShell, StatCard } from "../SectionShell";

export default function NotificationsSection() {
  const alerts = useAlerts();
  return (
    <SectionShell title="Notification centre">
      <div className="space-y-6">
        <ReadState query={alerts} what="The alerts" rows={6}>
          {({ openTotal, urgentTotal, open, closed }) => (
            <div className="space-y-6">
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
              <section aria-label="Open alerts" className="space-y-2">
                <h2 className="text-sm font-semibold">Open alerts</h2>
                {openTotal > open.length && (
                  <p className="text-xs text-muted-foreground">
                    The newest {open.length} of {formatInt(openTotal)} are
                    listed.
                  </p>
                )}
                <AlertList alerts={open} emptyTitle="No alert is open" />
              </section>
              <details>
                <summary className="cursor-pointer py-2 text-sm font-semibold">
                  Acknowledged alerts, newest {closed.length}
                </summary>
                <AlertList
                  alerts={closed}
                  emptyTitle="No alert has been acknowledged"
                />
              </details>
            </div>
          )}
        </ReadState>
        <AlertDeliveriesCard />
      </div>
    </SectionShell>
  );
}
