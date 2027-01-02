import { ShieldCheck } from "lucide-react";
import { DataTable, Panel, StatusPill } from "@/components/os/ui";
import { useRunLog, useStartLinkCheck } from "@/hooks/os/use-run-log";
import { describeLinkCheck } from "@/lib/admin/link-check";
import { errorText } from "@/lib/admin/read-error";
import { formatDateTime, formatInt, providerName } from "@/lib/os/format";
import { ConfirmButton } from "./confirm-button";
import { ReadState } from "./read-state";

/** The daily check that every listed test's page still exists. */
export function LinkChecks() {
  const runs = useRunLog("url-verification");
  const start = useStartLinkCheck();
  const running =
    runs.data?.[0] !== undefined &&
    describeLinkCheck(runs.data[0]).state === "running";

  return (
    <Panel
      title="Link checks"
      subtitle="Opens the provider's page for every listed test, daily at 05:15 UTC (06:15 in summer). A test whose page is gone loses its booking button until the page is back."
      actions={
        <ConfirmButton
          size="sm"
          variant="outline"
          className="h-10"
          icon={<ShieldCheck aria-hidden />}
          pending={start.isPending || running}
          title="Check every link now?"
          description="This opens every listed test's page on the providers' sites, a few at a time, and takes about three minutes. It updates which tests show a booking button. It changes no prices."
          confirmLabel="Check links"
          onConfirm={() => start.mutate()}
        >
          {running ? "Checking links" : "Check links now"}
        </ConfirmButton>
      }
    >
      {start.isError && (
        <p role="alert" className="mb-3 break-words text-sm text-rose-700">
          The check did not start. {errorText(start.error)}
        </p>
      )}
      <ReadState query={runs} what="The link checks">
        {(rows) => {
          const checks = rows.map((row) => ({
            row,
            result: describeLinkCheck(row),
          }));
          const latest = checks[0]?.result;
          return (
            <div className="space-y-4">
              {latest && (
                <p role="status" className="max-w-prose break-words text-sm">
                  {latest.summary}
                </p>
              )}
              <DataTable
                emptyText="No link check has run on this copy of the database."
                columns={[
                  { key: "started", label: "Started" },
                  { key: "result", label: "Result" },
                  { key: "total", label: "Links", align: "right" },
                  { key: "ok", label: "Working", align: "right" },
                  { key: "broken", label: "Broken", align: "right" },
                  { key: "unchecked", label: "Not checked", align: "right" },
                ]}
                rows={checks.map(({ row, result }) => {
                  // A run without figures has none, which is not none broken.
                  const figure = (n: number) =>
                    result.total > 0 ? formatInt(n) : "–";
                  return {
                    key: row.id,
                    cells: {
                      started: (
                        <span className="whitespace-nowrap text-xs">
                          {formatDateTime(row.started_at)}
                        </span>
                      ),
                      result: (
                        <StatusPill tone={result.tone}>
                          {result.label}
                        </StatusPill>
                      ),
                      total: figure(result.total),
                      ok: figure(result.ok),
                      broken: figure(result.broken),
                      unchecked: figure(result.unchecked),
                    },
                  };
                })}
              />
              {latest && latest.providers.length > 0 && (
                <details className="text-sm">
                  <summary className="cursor-pointer py-2 font-medium">
                    Latest check by provider
                  </summary>
                  <DataTable
                    columns={[
                      { key: "provider", label: "Provider" },
                      { key: "total", label: "Links", align: "right" },
                      { key: "ok", label: "Working", align: "right" },
                      { key: "broken", label: "Broken", align: "right" },
                      {
                        key: "unchecked",
                        label: "Not checked",
                        align: "right",
                      },
                    ]}
                    rows={latest.providers.map((provider) => ({
                      key: provider.providerId,
                      cells: {
                        provider: providerName(provider.providerId),
                        total: formatInt(provider.total),
                        ok: formatInt(provider.ok),
                        broken: formatInt(provider.broken),
                        unchecked: formatInt(provider.unchecked),
                      },
                    }))}
                  />
                </details>
              )}
            </div>
          );
        }}
      </ReadState>
    </Panel>
  );
}
