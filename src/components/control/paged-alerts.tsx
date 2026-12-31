import { useAlertList } from "@/hooks/os/use-alerts";
import { AlertList } from "./alert-list";
import { OlderButton } from "./older-button";
import { ReadState } from "./read-state";

/** One list of alerts with a way to every older one. */
export function PagedAlerts({
  acknowledged,
  emptyTitle,
}: {
  acknowledged: boolean;
  emptyTitle: string;
}) {
  const list = useAlertList(acknowledged);
  return (
    <ReadState
      query={list.query}
      what={acknowledged ? "The acknowledged alerts" : "The open alerts"}
      rows={6}
    >
      {({ total, rows }) => (
        <div className="space-y-3">
          <AlertList alerts={rows} emptyTitle={emptyTitle} />
          <OlderButton
            shown={rows.length}
            total={total}
            noun="alerts"
            hasOlder={list.hasOlder}
            loading={list.loadingOlder}
            onOlder={list.loadOlder}
          />
        </div>
      )}
    </ReadState>
  );
}
