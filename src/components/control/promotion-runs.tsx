import { RefreshCw } from "lucide-react";
import { DataTable, Panel, StatusPill } from "@/components/os/ui";
import { useRunLog, useRunPromotion } from "@/hooks/os/use-run-log";
import { toPromotionResult } from "@/lib/admin/promotion-result";
import { actionErrorText } from "@/lib/admin/read-error";
import { formatDateTime } from "@/lib/os/format";
import { ConfirmButton } from "./confirm-button";
import { ReadState } from "./read-state";

const TONE: Record<string, { tone: "ok" | "warn" | "idle"; label: string }> = {
  completed: { tone: "ok", label: "Finished" },
  partial: { tone: "warn", label: "Left some out" },
  running: { tone: "idle", label: "Running" },
};

/** The job that links each listed test to its master test. */
export function PromotionRuns() {
  const runs = useRunLog("promote-provider-tests");
  const promote = useRunPromotion();
  return (
    <Panel
      title="Promotion runs"
      subtitle="Links every listed test to its master test, so the comparison pages can show it. Runs every six hours, after the price syncs."
      actions={
        <ConfirmButton
          size="sm"
          variant="outline"
          className="h-10"
          icon={<RefreshCw aria-hidden />}
          pending={promote.isPending}
          title="Link every listed test again?"
          description="This reads every listed test and writes its master test and its link, as the six-hourly job does. The comparison pages use both. It changes no prices."
          confirmLabel="Link tests"
          onConfirm={() => promote.mutate()}
        >
          {promote.isPending ? "Linking tests" : "Link tests now"}
        </ConfirmButton>
      }
    >
      {promote.isError ? (
        <p role="alert" className="mb-3 text-sm text-rose-700">
          The job did not run. {actionErrorText(promote.error)}
        </p>
      ) : (
        promote.data && (
          <p
            role={promote.data.ok ? "status" : "alert"}
            className={`mb-3 max-w-prose break-words text-sm ${promote.data.ok ? "" : "text-rose-700"}`}
          >
            {promote.data.ok ? "Finished. " : "Not finished cleanly. "}
            {promote.data.message}
          </p>
        )
      )}
      <ReadState query={runs} what="The promotion runs">
        {(rows) => (
          <DataTable
            emptyText="No run is recorded yet. The job records its runs since 29/12/2026."
            columns={[
              { key: "started", label: "Started" },
              { key: "result", label: "Result" },
              { key: "found", label: "What it did" },
            ]}
            rows={rows.map((row) => {
              const result = TONE[row.status] ?? {
                tone: "error" as const,
                label: "Failed",
              };
              return {
                key: row.id,
                cells: {
                  started: (
                    <span className="whitespace-nowrap text-xs">
                      {formatDateTime(row.started_at)}
                    </span>
                  ),
                  result: (
                    <StatusPill tone={result.tone}>{result.label}</StatusPill>
                  ),
                  found: (
                    <span className="block min-w-48 break-words">
                      {row.status === "running"
                        ? "Not finished yet."
                        : toPromotionResult(
                            row.status === "completed" ? 200 : 500,
                            row.details,
                          ).message}
                    </span>
                  ),
                },
              };
            })}
          />
        )}
      </ReadState>
    </Panel>
  );
}
