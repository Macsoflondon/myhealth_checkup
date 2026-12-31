import type { PlatformHealthFigures } from "@/api/supabase/control-figures.api";
import type { PriceSyncStatusRow } from "@/api/supabase/priceSync.api";
import { usePlatformHealth } from "@/hooks/os/use-control-figures";
import { usePriceSyncStatus } from "@/hooks/os/use-price-sync";
import {
  platformHealth,
  type PlatformHealth,
} from "@/lib/admin/platform-health";
import { formatDateTime, formatInt } from "@/lib/os/format";
import { Link } from "@/lib/router-compat";
import { ReadState } from "../read-state";
import { HealthDot, SectionShell, StatCard } from "../SectionShell";

const VERDICT: Record<PlatformHealth["state"], string> = {
  good: "Healthy",
  warn: "Needs a look",
  bad: "Needs action",
  unknown: "Not known",
};

const MoreLink = ({ to, children }: { to: string; children: string }) => (
  <Link to={to} className="underline underline-offset-2">
    {children}
  </Link>
);

/**
 * How many master tests have a listed test. A master test stays in the
 * catalogue after its last test is taken off sale, so the two numbers differ.
 */
function masterTestsHint(
  catalogue: PlatformHealthFigures["catalogue"],
): string {
  const linked = catalogue.master_tests_linked;
  if (typeof linked !== "number") {
    return `${formatInt(catalogue.provider_links)} links to listed tests`;
  }
  const without = Math.max(0, catalogue.master_tests - linked);
  return without === 0
    ? "Each has a listed test"
    : `${formatInt(linked)} have a listed test, ${formatInt(without)} have none`;
}

export default function OverviewSection() {
  const health = usePlatformHealth();
  const syncs = usePriceSyncStatus();
  return (
    <SectionShell title="Platform health">
      <ReadState query={health} what="Platform health" rows={6}>
        {(figures) => (
          // Without both reads there is no score: a missing one could hide a
          // fault behind 100.
          <ReadState query={syncs} what="The price sync status" rows={2}>
            {(rows) => (
              <Health
                figures={figures}
                health={platformHealth(figures, rows)}
                syncs={rows}
              />
            )}
          </ReadState>
        )}
      </ReadState>
    </SectionShell>
  );
}

function Health({
  figures,
  health,
  syncs,
}: {
  figures: PlatformHealthFigures;
  health: PlatformHealth;
  syncs: readonly PriceSyncStatusRow[];
}) {
  const { incidents, catalogue, price_syncs: runs } = figures;
  const openIncidents =
    incidents.critical + incidents.high + incidents.medium + incidents.low;
  const down = figures.checks.filter((check) => check.status !== "ok").length;
  const listed = syncs.filter((row) => row.active_tests > 0);
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border bg-card p-4 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-sm font-medium text-muted-foreground">
              Health score
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-3">
              <HealthDot
                state={health.state === "unknown" ? "idle" : health.state}
              />
              <span className="text-4xl font-semibold tabular-nums">
                {health.score ?? "–"}
                {health.score !== null && (
                  <span className="text-xl text-muted-foreground">/100</span>
                )}
              </span>
              <span className="text-sm font-medium">
                {VERDICT[health.state]}
              </span>
            </p>
          </div>
          <p className="text-xs text-muted-foreground">
            Health checks last ran {formatDateTime(health.lastCheckedAt)}
          </p>
        </div>

        {health.score === null ? (
          <p className="mt-4 text-sm text-muted-foreground">
            No health check has run on this copy of the database, so there is no
            score.
          </p>
        ) : health.reasons.length === 0 ? (
          <p className="mt-4 text-sm">
            All {health.checksRun} checks pass, every provider&apos;s prices are
            up to date and no incident is open.
          </p>
        ) : (
          <>
            <h3 className="mt-5 text-sm font-semibold">Why it is not 100</h3>
            <ul className="mt-2 divide-y border-y">
              {health.reasons.map((reason) => (
                <li key={reason.id} className="flex gap-3 py-3 text-sm">
                  <span className="w-9 shrink-0 text-right font-semibold tabular-nums">
                    −{reason.points}
                  </span>
                  <span className="min-w-0 break-words">
                    <MoreLink to={reason.to}>{reason.label}</MoreLink>
                    <span className="mt-0.5 block text-muted-foreground">
                      {reason.detail}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">
              Each kind of problem has a limit, so −0 means its limit is
              reached.
            </p>
          </>
        )}

        {health.watching.length > 0 && (
          <>
            <h3 className="mt-5 text-sm font-semibold">
              Failed last time, not yet counted
            </h3>
            <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
              {health.watching.map((check) => (
                <li key={check.check_id} className="break-words">
                  {check.label}
                  {check.detail ? `: ${check.detail}` : ""}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard
          label="Listed tests"
          value={formatInt(catalogue.listed_tests)}
          hint={`From ${catalogue.providers} providers`}
        />
        <StatCard
          label="Master tests"
          value={formatInt(catalogue.master_tests)}
          hint={masterTestsHint(catalogue)}
        />
        <StatCard
          label="Price syncs, 24 hours"
          value={formatInt(runs.runs)}
          tone={runs.failed > 0 ? "bad" : runs.partial > 0 ? "warn" : "default"}
          hint={`${runs.failed} failed, ${runs.partial} partial`}
        />
        <StatCard
          label="Last price sync"
          value={
            <span className="text-lg">
              {formatDateTime(runs.last_started_at)}
            </span>
          }
          hint={<MoreLink to="/control/providers">Every provider</MoreLink>}
        />
        <StatCard
          label="Health checks"
          value={`${figures.checks.length - down} of ${figures.checks.length}`}
          tone={
            down > 0
              ? "bad"
              : health.silent
                ? "warn"
                : figures.checks.length > 0
                  ? "good"
                  : "default"
          }
          hint={
            health.silent
              ? `Passed as of ${formatDateTime(health.lastCheckedAt)}`
              : "Pass now"
          }
        />
        <StatCard
          label="Open incidents"
          value={formatInt(openIncidents)}
          tone={
            incidents.critical + incidents.high > 0
              ? "bad"
              : openIncidents > 0
                ? "warn"
                : "good"
          }
          hint={
            <MoreLink to="/control/soc-watch?tab=incidents">
              {`${incidents.critical} critical, ${incidents.high} high, ${incidents.medium} medium, ${incidents.low} low`}
            </MoreLink>
          }
        />
        <StatCard
          label="Open alerts"
          value={formatInt(figures.open_alerts)}
          tone={figures.open_alerts > 0 ? "warn" : "good"}
          hint={<MoreLink to="/control/notifications">See alerts</MoreLink>}
        />
        <StatCard
          label="Providers with tests listed"
          value={formatInt(listed.length)}
          hint={`${listed.filter((row) => row.last_cycle?.status === "success").length} synced in full last time`}
        />
      </div>
    </div>
  );
}
