import { DataTable, EmptyState, Panel } from "@/components/os/ui";
import { usePageReads } from "@/hooks/os/use-run-log";
import { formatInt, providerName } from "@/lib/os/format";
import { Link } from "@/lib/router-compat";
import { ReadState } from "./read-state";

/** Pages and feeds the latest price syncs could not read, with the reason. */
export function PageReadsPanel() {
  const reads = usePageReads();
  return (
    <Panel
      title="Pages the latest syncs could not read"
      subtitle="A page that did not answer keeps the price we already hold until the next sync, six hours later."
    >
      <ReadState query={reads} what="The page reads">
        {({ providers, problems }) => {
          const unknown = providers.filter((p) => p.read === null);
          const total = providers.reduce((sum, p) => sum + p.problems, 0);
          return (
            <div className="space-y-3">
              {providers.length === 0 ? (
                <EmptyState title="No price sync ran in the last day" />
              ) : problems.length === 0 ? (
                <p className="text-sm">
                  The latest syncs reported no page they could not read.
                </p>
              ) : (
                <DataTable
                  columns={[
                    { key: "provider", label: "Provider" },
                    { key: "page", label: "Test or page" },
                    { key: "reason", label: "Reason" },
                  ]}
                  rows={problems.map((problem, index) => ({
                    key: `${problem.providerId}:${index}`,
                    cells: {
                      provider: providerName(problem.providerId),
                      page: problem.url ? (
                        <a
                          href={problem.url}
                          target="_blank"
                          rel="noreferrer"
                          className="break-all underline underline-offset-2"
                        >
                          {problem.test ?? problem.url}
                        </a>
                      ) : (
                        (problem.test ?? "The whole feed")
                      ),
                      reason: problem.message,
                    },
                  }))}
                />
              )}
              {total > problems.length && (
                <p className="text-xs text-muted-foreground">
                  {formatInt(total - problems.length)} more were counted but not
                  stored.
                </p>
              )}
              {unknown.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  No page count recorded yet:{" "}
                  {unknown.map((p) => providerName(p.providerId)).join(", ")}.
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                Pages that opened but gave no biomarker list are on{" "}
                <Link
                  to="/control/biomarker-audit"
                  className="underline underline-offset-2"
                >
                  Biomarker audit
                </Link>
                .
              </p>
            </div>
          );
        }}
      </ReadState>
    </Panel>
  );
}
