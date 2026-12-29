import { DataTable, Panel, StatusPill } from "@/components/os/ui";
import { usePriceSyncRuns } from "@/hooks/os/use-run-log";
import { formatDateTime, formatInt, providerName } from "@/lib/os/format";
import { ReadState } from "./read-state";

const RESULT: Record<
  string,
  { tone: "ok" | "warn" | "idle" | "error"; label: string }
> = {
  success: { tone: "ok", label: "Synced" },
  partial: { tone: "warn", label: "Partly synced" },
  error: { tone: "error", label: "Failed" },
  failed: { tone: "error", label: "Failed" },
  running: { tone: "idle", label: "Running" },
};

/** "2 problems. First: the page answered HTTP 503", or null. */
function problemText(errors: unknown): string | null {
  if (!Array.isArray(errors) || errors.length === 0) return null;
  const first: unknown = errors[0];
  const message =
    typeof first === "string"
      ? first
      : first !== null &&
          typeof first === "object" &&
          "message" in first &&
          typeof first.message === "string"
        ? first.message
        : "no reason stored";
  return errors.length === 1
    ? message
    : `${errors.length} problems. First: ${message}`;
}

/** The newest runs of the price syncs, scheduled or started by hand. */
export function PriceSyncRuns() {
  const runs = usePriceSyncRuns();
  return (
    <Panel
      title="Latest price sync runs"
      subtitle="The newest 20 runs of any provider. A large provider is read in several runs."
    >
      <ReadState query={runs} what="The price sync runs" rows={6}>
        {(rows) => (
          <DataTable
            emptyText="No price sync has run on this copy of the database."
            columns={[
              { key: "started", label: "Started" },
              { key: "provider", label: "Provider" },
              { key: "result", label: "Result" },
              { key: "seen", label: "Seen", align: "right" },
              { key: "updated", label: "Updated", align: "right" },
              { key: "new", label: "New", align: "right" },
              { key: "off", label: "Taken off", align: "right" },
            ]}
            rows={rows.map((run) => {
              const result = RESULT[run.status] ?? {
                tone: "idle" as const,
                label: run.status,
              };
              const problem = problemText(run.errors);
              return {
                key: run.id,
                cells: {
                  started: (
                    <span className="whitespace-nowrap text-xs">
                      {formatDateTime(run.started_at)}
                    </span>
                  ),
                  provider: providerName(run.provider_id),
                  result: (
                    <div className="min-w-32 max-w-xs space-y-1">
                      <StatusPill tone={result.tone}>{result.label}</StatusPill>
                      {problem && (
                        <p className="break-words text-xs text-muted-foreground">
                          {problem}
                        </p>
                      )}
                    </div>
                  ),
                  seen: formatInt(run.tests_seen),
                  updated: formatInt(run.tests_updated),
                  new: formatInt(run.tests_new),
                  off: formatInt(run.tests_deactivated),
                },
              };
            })}
          />
        )}
      </ReadState>
    </Panel>
  );
}
