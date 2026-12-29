import { usePlatformHealth } from "@/hooks/os/use-control-figures";
import { useRunLog } from "@/hooks/os/use-run-log";
import { describeLinkCheck } from "@/lib/admin/link-check";
import { formatDateTime, formatInt } from "@/lib/os/format";
import { LinkChecks } from "../link-checks";
import { PriceSyncPanel } from "../PriceSyncPanel";
import { PriceSyncRuns } from "../price-sync-runs";
import { PromotionRuns } from "../promotion-runs";
import { ReadState } from "../read-state";
import { SectionShell, StatCard } from "../SectionShell";

export default function CrawlsSection() {
  return (
    <SectionShell title="Crawl and scrape centre">
      <div className="space-y-6">
        <Totals />
        <PriceSyncPanel />
        <PriceSyncRuns />
        <LinkChecks />
        <PromotionRuns />
      </div>
    </SectionShell>
  );
}

function Totals() {
  const health = usePlatformHealth();
  const checks = useRunLog("url-verification");
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <ReadState query={health} what="The price sync totals" rows={2}>
        {({ price_syncs: runs }) => (
          <div className="grid grid-cols-2 gap-3">
            <StatCard
              label="Price sync runs, 24 hours"
              value={formatInt(runs.runs)}
              hint={`Last started ${formatDateTime(runs.last_started_at)}`}
            />
            <StatCard
              label="Failed or partial, 24 hours"
              value={formatInt(runs.failed + runs.partial)}
              tone={
                runs.failed > 0 ? "bad" : runs.partial > 0 ? "warn" : "good"
              }
              hint={`${runs.failed} failed, ${runs.partial} partial`}
            />
          </div>
        )}
      </ReadState>
      <ReadState query={checks} what="The latest link check" rows={2}>
        {(rows) => {
          // A check still running has no figures yet: show the one before.
          const done = rows
            .map((row) => ({ row, result: describeLinkCheck(row) }))
            .find(({ result }) => result.total > 0);
          const when = done ? formatDateTime(done.row.started_at) : null;
          return (
            <div className="grid grid-cols-2 gap-3">
              <StatCard
                label="Links that work"
                value={
                  done
                    ? `${formatInt(done.result.ok)} of ${formatInt(done.result.total)}`
                    : "–"
                }
                hint={
                  when
                    ? `Checked ${when}. ${formatInt(done?.result.unchecked)} could not be checked.`
                    : "No link check with figures yet"
                }
              />
              <StatCard
                label="Broken links"
                value={done ? formatInt(done.result.broken) : "–"}
                tone={
                  !done ? "default" : done.result.broken > 0 ? "warn" : "good"
                }
                hint={when ? `Checked ${when}` : undefined}
              />
            </div>
          );
        }}
      </ReadState>
    </div>
  );
}
