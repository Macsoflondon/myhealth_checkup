import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  Play,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { PriceSyncStatusRow } from "@/api/supabase/priceSync.api";
import { getProviderName } from "@/constants/providers";
import {
  usePriceSyncStatus,
  useRequestPriceSync,
} from "@/hooks/os/use-price-sync";
import { formatDateTime, formatTime } from "@/lib/os/format";
import { ConfirmButton } from "./confirm-button";

const SYNC_EFFECT =
  "This reads the provider's own site and updates the live prices, links and descriptions to match, as the six-hourly schedule does. A provider synced in the last 15 minutes is skipped.";

function CycleBadge({ status }: { status: string | undefined }) {
  switch (status) {
    case "success":
      return (
        <Badge className="bg-emerald-600 hover:bg-emerald-600">
          <CheckCircle2 className="mr-1 h-3 w-3" />
          Synced
        </Badge>
      );
    case "partial":
      return (
        <Badge className="bg-amber-500 hover:bg-amber-500">
          <AlertTriangle className="mr-1 h-3 w-3" />
          Partly synced
        </Badge>
      );
    case "running":
      return (
        <Badge variant="secondary">
          <Loader2 className="mr-1 h-3 w-3 animate-spin" />
          Running
        </Badge>
      );
    case undefined:
      return (
        <Badge variant="outline">
          <Clock className="mr-1 h-3 w-3" />
          No runs yet
        </Badge>
      );
    // "error", "failed" and anything this panel does not know: never Synced.
    default:
      return (
        <Badge variant="destructive">
          <XCircle className="mr-1 h-3 w-3" />
          Failed
        </Badge>
      );
  }
}

function ProviderRow({
  row,
  busy,
  disabled,
  onSync,
}: {
  row: PriceSyncStatusRow;
  busy: boolean;
  disabled: boolean;
  onSync: () => void;
}) {
  const cycle = row.last_cycle;
  const queued = row.queued_jobs > 0;
  return (
    <li className="flex flex-col gap-3 border-t px-4 py-3 first:border-t-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">
            {getProviderName(row.provider_id)}
          </span>
          <CycleBadge status={cycle?.status} />
          {queued && (
            <Badge variant="secondary">
              <Loader2 className="mr-1 h-3 w-3 animate-spin" />
              {row.queued_jobs} queued, next at {formatTime(row.next_job_at)}
            </Badge>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {row.active_tests} active tests
          {cycle
            ? ` · last sync ${formatDateTime(cycle.finished_at ?? cycle.started_at)}: ${cycle.tests_seen} checked, ${cycle.tests_updated} updated, ${cycle.tests_new} new`
            : ""}
          {cycle && cycle.errors > 0
            ? `, ${cycle.errors} ${cycle.errors === 1 ? "error" : "errors"}`
            : ""}
          {row.next_scheduled_at
            ? ` · next scheduled ${formatTime(row.next_scheduled_at)}`
            : ""}
        </p>
        {row.last_request_failure && (
          <p className="text-xs text-destructive">
            Last manual sync: {row.last_request_failed_jobs} of its requests
            failed. {row.last_request_failure}
          </p>
        )}
      </div>
      <ConfirmButton
        size="sm"
        variant="outline"
        className="h-10 shrink-0 self-start sm:self-center"
        icon={<Play aria-hidden />}
        disabled={disabled || queued}
        pending={busy}
        title={`Sync ${getProviderName(row.provider_id)} now?`}
        description={SYNC_EFFECT}
        confirmLabel="Sync now"
        onConfirm={onSync}
      >
        Sync now
      </ConfirmButton>
    </li>
  );
}

/**
 * Manual controls for the live mhc-* price sync. Each button queues the same
 * jobs pg_cron runs every six hours, keeping their spacing; results land in
 * scrape_runs like any scheduled run.
 */
export function PriceSyncPanel() {
  const status = usePriceSyncStatus();
  const sync = useRequestPriceSync();

  const rows = status.data ?? [];
  const busyProvider = sync.isPending ? (sync.variables ?? "all") : null;

  return (
    <section
      aria-labelledby="price-sync-heading"
      className="overflow-hidden rounded-xl border bg-card"
    >
      <div className="flex flex-col gap-3 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="price-sync-heading" className="text-sm font-semibold">
            Price sync
          </h2>
          <p className="text-xs text-muted-foreground">
            Runs the same mhc-* jobs as the six-hourly schedule. Results appear
            here within a few minutes.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            className="h-10"
            onClick={() => void status.refetch()}
            disabled={status.isFetching}
            aria-label="Refresh price sync status"
          >
            <RefreshCw
              className={`h-4 w-4 ${status.isFetching ? "animate-spin" : ""}`}
            />
          </Button>
          <ConfirmButton
            size="sm"
            className="h-10"
            icon={<Play aria-hidden />}
            disabled={sync.isPending}
            pending={busyProvider === "all"}
            title="Sync every provider now?"
            description={SYNC_EFFECT}
            confirmLabel="Sync all providers"
            onConfirm={() => sync.mutate(undefined)}
          >
            Sync all providers
          </ConfirmButton>
        </div>
      </div>

      {status.isError ? (
        <p role="alert" className="px-4 py-3 text-sm text-destructive">
          Price sync status could not be loaded:{" "}
          {status.error instanceof Error
            ? status.error.message
            : String(status.error)}
        </p>
      ) : status.isLoading ? (
        <p className="flex items-center gap-2 px-4 py-3 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading price sync status
        </p>
      ) : (
        <ul>
          {rows.map((row) => (
            <ProviderRow
              key={row.provider_id}
              row={row}
              busy={busyProvider === row.provider_id}
              disabled={sync.isPending}
              onSync={() => sync.mutate(row.provider_id)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
