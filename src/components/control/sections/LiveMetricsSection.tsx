import {
  LIVE_METRICS_SECONDS,
  useLiveMetrics,
} from "@/hooks/os/use-control-figures";
import { CALL_LOG_HINT, CALL_LOG_NOTE } from "@/lib/admin/function-call-logs";
import { formatInt, formatTime } from "@/lib/os/format";
import { ReadState } from "../read-state";
import { SectionShell, StatCard } from "../SectionShell";

export default function LiveMetricsSection() {
  const metrics = useLiveMetrics();
  return (
    <SectionShell title="Live operational metrics">
      <ReadState query={metrics} what="The figures for the last hour">
        {(m) => (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {formatTime(m.since)} to {formatTime(m.measured_at)}. Last updated
              at{" "}
              <time dateTime={m.measured_at} className="tabular-nums">
                {formatTime(m.measured_at, { seconds: true })}
              </time>
              , and again every {LIVE_METRICS_SECONDS} seconds while this tab is
              in view.
            </p>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              <StatCard
                label="Provider clicks"
                value={formatInt(m.provider_clicks)}
                hint="Clicks marked as automated on arrival left out. Provider clicks also leaves out page sweeps."
              />
              <StatCard
                label="Server function calls"
                value={formatInt(m.function_calls)}
                hint={`${formatInt(m.function_refusals)} refused as designed`}
              />
              <StatCard
                label="Function failures"
                value={formatInt(m.function_failures)}
                tone={m.function_failures > 0 ? "bad" : "good"}
                hint={CALL_LOG_HINT}
              />
              <StatCard
                label="Requests counted by rate limits"
                value={formatInt(m.limited_requests)}
                hint={`From ${formatInt(m.limited_callers)} ${m.limited_callers === 1 ? "caller" : "callers"}`}
              />
              <StatCard
                label="Blocked by the browser"
                value={formatInt(m.csp_reports)}
                hint="Security policy (CSP) reports"
                tone={m.csp_reports > 0 ? "warn" : "good"}
              />
              <StatCard
                label="Audit log events"
                value={formatInt(m.audit_events)}
              />
            </div>
            <p className="text-xs text-muted-foreground">{CALL_LOG_NOTE}</p>
          </div>
        )}
      </ReadState>
    </SectionShell>
  );
}
