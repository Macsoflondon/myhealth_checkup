import { ListChecks } from "lucide-react";
import { ConfirmButton } from "@/components/control/confirm-button";
import { PagedAlerts } from "@/components/control/paged-alerts";
import { Panel } from "@/components/os/ui";
import { useCheckTestCounts } from "@/hooks/os/use-alerts";
import { errorText } from "@/lib/admin/read-error";

/** Open price sync alerts, and the check that raises them. */
export function ScraperAlertsPanel() {
  const check = useCheckTestCounts();
  return (
    <Panel
      title="Price sync alerts"
      subtitle="Raised when a sync fails or a provider has far fewer listed tests than before. Checked every night."
      actions={
        <ConfirmButton
          size="sm"
          variant="outline"
          className="h-10"
          icon={<ListChecks aria-hidden />}
          pending={check.isPending}
          title="Check every provider's test count?"
          description="This counts each provider's listed tests, compares them with the last count and raises an alert for a provider that fell. It changes no test."
          confirmLabel="Check counts"
          onConfirm={() => check.mutate()}
        >
          Check test counts
        </ConfirmButton>
      }
    >
      <div className="space-y-3">
        {check.isError && (
          <p role="alert" className="break-words text-sm text-rose-700">
            The check did not finish. {errorText(check.error)}
          </p>
        )}
        {check.data && (
          <p role="status" className="text-sm">
            {check.data.checked} providers checked, {check.data.raised} new{" "}
            {check.data.raised === 1 ? "alert" : "alerts"}.
          </p>
        )}
        <PagedAlerts acknowledged={false} emptyTitle="No alert is open" />
      </div>
    </Panel>
  );
}
