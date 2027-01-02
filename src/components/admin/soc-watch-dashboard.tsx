import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw, Search } from "lucide-react";
import type { SocSummary } from "@/api/supabase/control-figures.api";
import {
  fetchSocSignals,
  SOC_SOURCES,
  type SocSignal,
  type SocSignals,
  type SocSource,
} from "@/api/supabase/socWatch.api";
import { SocIncidentsPanel } from "@/components/admin/soc-incidents-panel";
import { ReadState } from "@/components/control/read-state";
import { StatCard } from "@/components/control/SectionShell";
import { DataTable, EmptyState, Panel } from "@/components/os/ui";
import { Badge } from "@/components/ui/badge";
import { BusyButton } from "@/components/control/busy-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSocSummary } from "@/hooks/os/use-control-figures";
import {
  formatDate,
  formatDateTime,
  formatDateTimeYear,
  formatInt,
} from "@/lib/os/format";
import { Link, useSearchParams } from "@/lib/router-compat";
import type { SocSeverity } from "@/lib/socWatchUtils";
import { cn } from "@/lib/utils";

const WINDOWS = [
  { days: 1, label: "last 24 hours" },
  { days: 7, label: "last 7 days" },
  { days: 30, label: "last 30 days" },
] as const;

const SEVERITIES: SocSeverity[] = ["critical", "high", "medium", "low", "info"];

const SOURCE_LABELS: Record<SocSource, string> = {
  "security-scan": "Security scan changes",
  "operational-alert": "Operational alerts",
  "scraper-alert": "Price sync alerts",
  "edge-function": "Function failures",
  // A call that failed is listed too. The tile above counts the refused ones.
  "protected-call": "Protected calls refused or failed",
  cron: "Failed jobs",
  csp: "Blocked by the browser",
  audit: "Audit log",
  "role-audit": "Role changes",
};

const severityClasses: Record<SocSeverity, string> = {
  critical: "bg-clinical-alert text-clinical-alert-foreground",
  high: "bg-error text-error-foreground",
  medium: "bg-health-warning text-primary-foreground",
  low: "bg-primary-container text-primary-on-container",
  info: "bg-muted text-muted-foreground",
};

const statusClasses: Record<SocSignal["status"], string> = {
  open: "bg-error/10 text-error",
  resolved: "bg-primary-container text-primary-on-container",
  logged: "bg-muted text-muted-foreground",
};

const PAGE = 50;
const linkClass = "underline underline-offset-2";

function SeverityBadge({ severity }: { severity: SocSeverity }) {
  return (
    <Badge className={cn("capitalize", severityClasses[severity])}>
      {severity}
    </Badge>
  );
}

export function SocWatchDashboard() {
  const [params, setParams] = useSearchParams();
  const [days, setDays] = useState<number>(7);
  const summary = useSocSummary(days);
  const signals = useQuery({
    queryKey: ["control", "soc-watch", days],
    queryFn: () => fetchSocSignals(days),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

  // The filter lives in the address, so another tab can link to the rows
  // behind a figure.
  const source =
    SOC_SOURCES.find((known) => known === params.get("source")) ?? "all";
  const tab = params.get("tab") === "incidents" ? "incidents" : "signals";
  const open = (next: { tab: string; source?: SocSource | "all" }) =>
    setParams(
      (previous) => {
        const query = new URLSearchParams(previous);
        query.set("tab", next.tab);
        if (next.source === "all") query.delete("source");
        else if (next.source) query.set("source", next.source);
        return query;
      },
      { replace: true },
    );
  const period = WINDOWS.find((option) => option.days === days)?.label ?? "";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm font-medium">
          Period
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="h-10 rounded border bg-background px-3 text-sm font-normal"
          >
            {WINDOWS.map((option) => (
              <option key={option.days} value={option.days}>
                {option.label.replace("last", "Last")}
              </option>
            ))}
          </select>
        </label>
        <BusyButton
          variant="outline"
          className="h-10"
          busy={summary.isFetching || signals.isFetching}
          onClick={() => {
            void summary.refetch();
            void signals.refetch();
          }}
        >
          <RefreshCw
            className={
              summary.isFetching || signals.isFetching
                ? "animate-spin"
                : undefined
            }
            aria-hidden
          />
          Refresh
        </BusyButton>
      </div>

      <ReadState query={summary} what="The security figures" rows={3}>
        {(figures) => <Figures figures={figures} period={period} open={open} />}
      </ReadState>

      <Tabs value={tab} onValueChange={(value) => open({ tab: value })}>
        <TabsList>
          <TabsTrigger value="signals">Signals</TabsTrigger>
          <TabsTrigger value="incidents">Incidents</TabsTrigger>
        </TabsList>
        <TabsContent value="incidents" className="mt-4">
          <SocIncidentsPanel />
        </TabsContent>
        <TabsContent value="signals" className="mt-4 space-y-4">
          <Panel
            title={`Signals, ${period}`}
            subtitle="Anything still open is listed too, however old it is."
          >
            <ReadState query={signals} what="The signals" rows={8}>
              {(read) => (
                <Queue
                  key={`${source}:${days}`}
                  read={read}
                  source={source}
                  onSource={(next) => open({ tab: "signals", source: next })}
                />
              )}
            </ReadState>
          </Panel>
          {summary.data && <Coverage figures={summary.data} period={period} />}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Figures({
  figures,
  period,
  open,
}: {
  figures: SocSummary;
  period: string;
  open: (next: { tab: string; source?: SocSource | "all" }) => void;
}) {
  const { incidents, functions, protected_calls: calls, cron } = figures;
  const total =
    incidents.critical + incidents.high + incidents.medium + incidents.low;
  const show = (label: string, next: Parameters<typeof open>[0]) => (
    <button
      type="button"
      className={cn(linkClass, "text-left")}
      onClick={() => open(next)}
    >
      {label}
    </button>
  );
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Open incidents now"
          value={formatInt(total)}
          tone={
            incidents.critical + incidents.high > 0
              ? "bad"
              : total > 0
                ? "warn"
                : "good"
          }
          hint={show(
            `${incidents.critical} critical, ${incidents.high} high, ${incidents.medium} medium, ${incidents.low} low`,
            { tab: "incidents" },
          )}
        />
        <StatCard
          label={`Function failures, ${period}`}
          value={formatInt(functions.failures)}
          tone={functions.failures > 0 ? "bad" : "good"}
          hint={
            <>
              {show(`Of ${formatInt(functions.calls)} calls`, {
                tab: "signals",
                source: "edge-function",
              })}
              . {formatInt(functions.refused)} more were refused as designed.
            </>
          }
        />
        <StatCard
          label={`Refused protected calls, ${period}`}
          value={formatInt(calls.denied)}
          tone={calls.denied > 0 ? "warn" : "good"}
          hint={show(`Of ${formatInt(calls.total)} calls`, {
            tab: "signals",
            source: "protected-call",
          })}
        />
        <StatCard
          label="Jobs failing now"
          value={formatInt(cron.failing_now)}
          tone={cron.failing_now > 0 ? "bad" : "good"}
          hint={
            <Link to="/control/automations" className={linkClass}>
              {`${formatInt(cron.runs)} runs, ${formatInt(cron.not_started)} failed in the database, ${period}`}
            </Link>
          }
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Counted in the database at {formatDateTime(figures.generated_at)}.
        {functions.kept_from !== null &&
          functions.kept_from > figures.since &&
          ` The function log goes back to ${formatDate(functions.kept_from)}, so it does not cover the whole period.`}
      </p>
    </div>
  );
}

function Queue({
  read,
  source,
  onSource,
}: {
  read: SocSignals;
  source: SocSource | "all";
  onSource: (source: SocSource | "all") => void;
}) {
  const [severity, setSeverity] = useState<SocSeverity | "all">("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);

  const listed = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return read.signals.filter(
      (signal) =>
        (source === "all" || signal.source === source) &&
        (severity === "all" || signal.severity === severity) &&
        (needle === "" ||
          `${signal.title} ${signal.description} ${signal.entity} ${signal.evidence}`
            .toLowerCase()
            .includes(needle)),
    );
  }, [read.signals, source, severity, query]);
  // A source with more rows than are listed here is named, with its total.
  const cut = SOC_SOURCES.filter(
    (known) =>
      (source === "all" || source === known) &&
      (read.matching[known] ?? 0) >
        read.signals.filter((signal) => signal.source === known).length,
  );

  return (
    <div className="space-y-4">
      {read.unread.length > 0 && (
        <p role="alert" className="text-sm text-rose-700 dark:text-rose-400">
          Not listed, because they could not be read:{" "}
          {read.unread
            .map((item) => `${SOURCE_LABELS[item.source]} (${item.reason})`)
            .join(", ")}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {(["all", ...SOC_SOURCES] as const).map((item) => (
          <Button
            key={item}
            type="button"
            size="sm"
            variant={source === item ? "default" : "outline"}
            aria-pressed={source === item}
            onClick={() => onSource(item)}
          >
            {item === "all"
              ? "All"
              : `${SOURCE_LABELS[item]} (${read.matching[item] === undefined ? "–" : formatInt(read.matching[item])})`}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs font-medium">
          Severity
          <select
            value={severity}
            onChange={(e) => setSeverity(e.target.value as SocSeverity | "all")}
            className="mt-1 block h-10 rounded border bg-background px-3 text-sm capitalize"
          >
            {["all", ...SEVERITIES].map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0 flex-1 basis-52 text-xs font-medium">
          Search the signals listed here
          <span className="relative mt-1 block">
            <Search
              className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground"
              aria-hidden
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-10 pl-9"
            />
          </span>
        </label>
      </div>
      {cut.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Only the newest are listed for{" "}
          {cut
            .map(
              (known) =>
                `${SOURCE_LABELS[known].toLowerCase()} (${read.signals.filter((s) => s.source === known).length} of ${formatInt(read.matching[known])})`,
            )
            .join(", ")}
          .{" "}
          {cut.includes("edge-function") && (
            <Link to="/control/ops" className={linkClass}>
              Operations status counts every failure by function.
            </Link>
          )}
        </p>
      )}

      {listed.length === 0 ? (
        <EmptyState
          title={
            read.signals.length === 0
              ? "Nothing to look at in this period"
              : "No signal matches these filters"
          }
        />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Signal</TableHead>
                <TableHead>Severity</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>When</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {listed.slice(0, limit).map((signal) => (
                <TableRow key={signal.id}>
                  <TableCell className="min-w-56">
                    <span className="block font-medium">{signal.title}</span>
                    <span className="mt-0.5 block max-w-xl break-words text-xs text-muted-foreground">
                      {signal.entity}
                      {signal.description ? `: ${signal.description}` : ""}
                    </span>
                  </TableCell>
                  <TableCell>
                    <SeverityBadge severity={signal.severity} />
                  </TableCell>
                  <TableCell>
                    <Badge
                      className={cn("capitalize", statusClasses[signal.status])}
                    >
                      {signal.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {formatDateTimeYear(signal.occurredAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <span role="status">
              {Math.min(limit, listed.length)} of {listed.length} shown
            </span>
            {listed.length > limit && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setLimit((shown) => shown + PAGE)}
              >
                Show {Math.min(PAGE, listed.length - limit)} more
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** What every source recorded, so a quiet source and a broken one differ. */
function Coverage({
  figures,
  period,
}: {
  figures: SocSummary;
  period: string;
}) {
  const rows: [string, string, string][] = [
    [
      "Server functions",
      `${formatInt(figures.functions.calls)} calls`,
      `${formatInt(figures.functions.failures)} failures`,
    ],
    [
      "Protected calls",
      `${formatInt(figures.protected_calls.total)} calls`,
      `${formatInt(figures.protected_calls.denied)} refused`,
    ],
    [
      "Scheduled jobs",
      `${formatInt(figures.cron.runs)} runs`,
      `${formatInt(figures.cron.failing_now)} failing now`,
    ],
    [
      "Price sync alerts",
      `${formatInt(figures.scraper_alerts.raised)} raised`,
      `${formatInt(figures.scraper_alerts.open)} open`,
    ],
    [
      "Blocked by the browser",
      `${formatInt(figures.csp_reports)} reports`,
      "–",
    ],
    ["Audit log", `${formatInt(figures.audit_events)} events`, "–"],
    ["Role changes", `${formatInt(figures.role_changes)} changes`, "–"],
    [
      "Rate limits, last hour only",
      // One request can count towards several limits, some shared by everybody,
      // so these are neither requests nor callers.
      `${formatInt(figures.rate_limits.requests)} counts`,
      "–",
    ],
  ];
  const scan = figures.latest_scan;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Panel title={`Every source, ${period}`}>
        <DataTable
          columns={[
            { key: "source", label: "Source" },
            { key: "recorded", label: "Recorded", align: "right" },
            { key: "attention", label: "To look at", align: "right" },
          ]}
          rows={rows.map(([source, recorded, attention]) => ({
            key: source,
            cells: { source, recorded, attention },
          }))}
        />
      </Panel>
      <Panel title="Latest security scan">
        {scan ? (
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-muted-foreground">
                Findings on {formatDateTime(scan.scanned_at)}
              </dt>
              <dd className="font-semibold">
                {scan.total}: {scan.errors} errors, {scan.warnings} warnings
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">
                Changes nobody has reviewed, of any age
              </dt>
              <dd className="font-semibold">
                <Link to="/control/security-diff" className={linkClass}>
                  {formatInt(figures.security_scans.unreviewed_changes)}
                </Link>
              </dd>
            </div>
          </dl>
        ) : (
          <EmptyState title="No security scan has run yet" />
        )}
      </Panel>
    </div>
  );
}
