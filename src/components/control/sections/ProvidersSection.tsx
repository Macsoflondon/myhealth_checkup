import type { PriceSyncStatusRow } from "@/api/supabase/priceSync.api";
import { DataTable, StatusPill } from "@/components/os/ui";
import { usePriceChanges } from "@/hooks/os/use-control-figures";
import { usePriceSyncStatus } from "@/hooks/os/use-price-sync";
import { useImageCheck, usePageReads } from "@/hooks/os/use-run-log";
import { staleSyncReason } from "@/lib/admin/platform-health";
import { formatDateTime, formatInt, providerName } from "@/lib/os/format";
import { PageReadsPanel } from "../page-reads-panel";
import { PRICE_CHANGE_DAYS, PriceChangesPanel } from "../price-changes-panel";
import { ReadState } from "../read-state";
import { SectionShell, StatCard } from "../SectionShell";

/** How the provider's last sync went, judged by its age as well. */
function syncState(row: PriceSyncStatusRow): {
  tone: "ok" | "warn" | "error" | "idle";
  label: string;
} {
  if (row.active_tests === 0) return { tone: "idle", label: "No tests listed" };
  if (!row.last_cycle) return { tone: "error", label: "Never synced" };
  if (["error", "failed"].includes(row.last_cycle.status))
    return { tone: "error", label: "Failed" };
  if (staleSyncReason(row, Date.now()))
    return { tone: "error", label: "Out of date" };
  return row.last_cycle.status === "partial"
    ? { tone: "warn", label: "Partly synced" }
    : { tone: "ok", label: "Synced" };
}

export default function ProvidersSection() {
  const syncs = usePriceSyncStatus();
  return (
    <SectionShell title="Provider monitoring">
      <div className="space-y-6">
        <ReadState query={syncs} what="The providers" rows={9}>
          {(rows) => <Providers rows={rows} />}
        </ReadState>
        <PriceChangesPanel />
        <PageReadsPanel />
      </div>
    </SectionShell>
  );
}

function Providers({ rows }: { rows: readonly PriceSyncStatusRow[] }) {
  // Extras: a column stays a dash when its own read failed or is not in yet.
  const changes = usePriceChanges(PRICE_CHANGE_DAYS);
  const reads = usePageReads();
  const pictures = useImageCheck();

  const listed = rows.filter((row) => row.active_tests > 0);
  const toLookAt = listed.filter((row) => syncState(row).tone !== "ok");
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Providers" value={formatInt(listed.length)} />
        <StatCard
          label="Listed tests"
          value={formatInt(rows.reduce((sum, r) => sum + r.active_tests, 0))}
        />
        <StatCard
          label="Providers to look at"
          value={formatInt(toLookAt.length)}
          tone={toLookAt.length > 0 ? "warn" : "good"}
          hint={
            toLookAt.length > 0
              ? toLookAt.map((row) => providerName(row.provider_id)).join(", ")
              : "Every last sync finished in full"
          }
        />
        <StatCard
          label={`Price changes, ${PRICE_CHANGE_DAYS} days`}
          value={changes.data ? formatInt(changes.data.total) : "–"}
          hint={changes.isError ? "Could not be read" : undefined}
        />
      </div>

      <div className="rounded-xl border bg-card p-4">
        <DataTable
          emptyText="No provider has listed tests on this copy of the database."
          columns={[
            { key: "provider", label: "Provider" },
            { key: "tests", label: "Listed tests", align: "right" },
            { key: "sync", label: "Last price sync" },
            { key: "found", label: "Updated, new, taken off", align: "right" },
            { key: "pages", label: "Pages not read", align: "right" },
            { key: "pictures", label: "Pictures fine", align: "right" },
            { key: "next", label: "Next sync" },
          ]}
          rows={[...rows]
            .sort((a, b) => b.active_tests - a.active_tests)
            .map((row) => {
              const state = syncState(row);
              const cycle = row.last_cycle;
              const pages = reads.data?.providers.find(
                (p) => p.providerId === row.provider_id,
              );
              const picture = pictures.data?.providers.find(
                (p) => p.providerId === row.provider_id,
              );
              return {
                key: row.provider_id,
                cells: {
                  provider: providerName(row.provider_id),
                  tests: formatInt(row.active_tests),
                  sync: (
                    <span className="block min-w-32 space-y-1">
                      <StatusPill tone={state.tone}>{state.label}</StatusPill>
                      <span className="block text-xs text-muted-foreground">
                        {formatDateTime(
                          cycle?.finished_at ?? cycle?.started_at,
                        )}
                      </span>
                    </span>
                  ),
                  found: cycle
                    ? `${formatInt(cycle.tests_updated)}, ${formatInt(cycle.tests_new)}, ${formatInt(cycle.tests_deactivated)}`
                    : "–",
                  pages: pages?.read == null ? "–" : formatInt(pages.unread),
                  pictures: picture
                    ? `${formatInt(picture.ok)} of ${formatInt(picture.total)}`
                    : "–",
                  next: (
                    <span className="whitespace-nowrap text-xs">
                      {formatDateTime(row.next_scheduled_at)}
                    </span>
                  ),
                },
              };
            })}
        />
        <p className="mt-3 text-xs text-muted-foreground">
          A dash means the figure is not recorded or could not be read. Pictures
          are checked weekly: Audit centre lists the ones to look at.
        </p>
      </div>
    </div>
  );
}
