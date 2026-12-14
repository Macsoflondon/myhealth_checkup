/**
 * Admin: Query & Runtime Performance (P2)
 * Edge function timings from edge_function_logs, web vitals through
 * mcp_web_vitals_summary() and cron jobs through admin_cron_overview().
 */
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  fetchCronOverview,
  fetchWebVitalsSummary,
} from "@/api/supabase/control.api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type Window = "1h" | "24h" | "7d";

const WINDOW_SQL: Record<Window, string> = {
  "1h": "1 hour",
  "24h": "24 hours",
  "7d": "7 days",
};

interface FnStat {
  function_name: string;
  count: number;
  p50: number;
  p95: number;
  p99: number;
  errors: number;
}
interface VitalStat {
  metric: string;
  route: string;
  count: number;
  p75: number;
  poor: number;
}
interface CronStat {
  job_name: string;
  runs: number;
  failures: number;
  avg: number | null;
  last_status: string;
  last_at: string;
}

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.floor((p / 100) * sorted.length),
  );
  return sorted[idx];
}

const AdminPerformancePage = () => {
  const [window, setWindow] = useState<Window>("24h");
  const [fnStats, setFnStats] = useState<FnStat[]>([]);
  const [vitalStats, setVitalStats] = useState<VitalStat[]>([]);
  const [cronStats, setCronStats] = useState<CronStat[]>([]);
  const [vitalSamples, setVitalSamples] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      const since = new Date(
        Date.now() -
          (window === "1h" ? 3600e3 : window === "24h" ? 86400e3 : 7 * 86400e3),
      ).toISOString();

      // Vitals are summarised by whole days, so the 1-hour view shows 24 hours.
      const vitalDays = window === "7d" ? 7 : 1;
      const [{ data: fnLogs }, vitals, cron] = await Promise.all([
        supabase
          .from("edge_function_logs")
          .select("function_name,duration_ms,status,http_status,created_at")
          .gte("created_at", since)
          .limit(10000),
        fetchWebVitalsSummary(vitalDays, 40).catch(() => null),
        fetchCronOverview().catch(() => []),
      ]);
      if (cancelled) return;

      // fn aggregation
      const fnMap = new Map<string, number[]>();
      const fnErr = new Map<string, number>();
      for (const r of fnLogs ?? []) {
        const arr = fnMap.get(r.function_name) ?? [];
        if (r.duration_ms != null) arr.push(r.duration_ms);
        fnMap.set(r.function_name, arr);
        if (r.status === "error" || (r.http_status && r.http_status >= 500)) {
          fnErr.set(r.function_name, (fnErr.get(r.function_name) ?? 0) + 1);
        }
      }
      const fnAgg: FnStat[] = [...fnMap.entries()]
        .map(([name, arr]) => {
          const s = [...arr].sort((a, b) => a - b);
          return {
            function_name: name,
            count: s.length,
            p50: percentile(s, 50),
            p95: percentile(s, 95),
            p99: percentile(s, 99),
            errors: fnErr.get(name) ?? 0,
          };
        })
        .sort((a, b) => b.p95 - a.p95);

      const vAgg: VitalStat[] = (vitals?.rows ?? []).slice(0, 40).map((r) => ({
        metric: r.metric,
        route: r.route,
        count: r.samples,
        p75: r.p75,
        poor: r.poor,
      }));

      // Every pg_cron job, with its last 24 hours.
      const cAgg: CronStat[] = cron
        .map((job) => ({
          job_name: job.jobname,
          runs: job.runs_24h,
          failures: job.failures_24h,
          avg: job.avg_duration_ms_24h,
          last_status: !job.active ? "paused" : (job.last_status ?? "not run yet"),
          last_at: job.last_run_at ?? "",
        }))
        .sort((a, b) => b.failures - a.failures || (b.avg ?? 0) - (a.avg ?? 0));

      setFnStats(fnAgg);
      setVitalStats(vAgg);
      setVitalSamples(vitals?.totalSamples ?? 0);
      setCronStats(cAgg);
      setLoading(false);
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [window]);

  const totals = useMemo(
    () => ({
      fnCalls: fnStats.reduce((s, r) => s + r.count, 0),
      fnErrors: fnStats.reduce((s, r) => s + r.errors, 0),
      vitals: vitalSamples,
    }),
    [fnStats, vitalSamples],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Select value={window} onValueChange={(v) => setWindow(v as Window)}>
          <SelectTrigger className="w-32">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="1h">Last 1h</SelectItem>
            <SelectItem value="24h">Last 24h</SelectItem>
            <SelectItem value="7d">Last 7d</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">
              Edge fn calls ({WINDOW_SQL[window]})
            </CardTitle>
          </CardHeader>
          <CardContent className="text-3xl font-mono">
            {totals.fnCalls.toLocaleString()}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Edge fn errors</CardTitle>
          </CardHeader>
          <CardContent className="text-3xl font-mono text-destructive">
            {totals.fnErrors.toLocaleString()}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Web Vitals samples</CardTitle>
          </CardHeader>
          <CardContent className="text-3xl font-mono">
            {totals.vitals.toLocaleString()}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Slowest edge functions (by p95)</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            "Loading…"
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Function</TableHead>
                  <TableHead className="text-right">Calls</TableHead>
                  <TableHead className="text-right">p50</TableHead>
                  <TableHead className="text-right">p95</TableHead>
                  <TableHead className="text-right">p99</TableHead>
                  <TableHead className="text-right">Errors</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {fnStats.slice(0, 25).map((r) => (
                  <TableRow key={r.function_name}>
                    <TableCell className="font-mono text-xs">
                      {r.function_name}
                    </TableCell>
                    <TableCell className="text-right">{r.count}</TableCell>
                    <TableCell className="text-right">{r.p50}ms</TableCell>
                    <TableCell className="text-right">
                      <Badge
                        variant={
                          r.p95 > 2000
                            ? "destructive"
                            : r.p95 > 800
                              ? "secondary"
                              : "outline"
                        }
                      >
                        {r.p95}ms
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">{r.p99}ms</TableCell>
                    <TableCell className="text-right">
                      {r.errors > 0 ? (
                        <Badge variant="destructive">{r.errors}</Badge>
                      ) : (
                        "0"
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {fnStats.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="text-center text-muted-foreground"
                    >
                      No data
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Worst web vitals (by poor count, p75)</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            "Loading…"
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Metric</TableHead>
                  <TableHead>Route</TableHead>
                  <TableHead className="text-right">Samples</TableHead>
                  <TableHead className="text-right">p75</TableHead>
                  <TableHead className="text-right">Poor</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {vitalStats.map((r, i) => (
                  <TableRow key={i}>
                    <TableCell>
                      <Badge variant="outline">{r.metric}</Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {r.route}
                    </TableCell>
                    <TableCell className="text-right">{r.count}</TableCell>
                    <TableCell className="text-right">
                      {Math.round(r.p75)}
                    </TableCell>
                    <TableCell className="text-right">
                      {r.poor > 0 ? (
                        <Badge variant="destructive">{r.poor}</Badge>
                      ) : (
                        "0"
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {vitalStats.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="text-center text-muted-foreground"
                    >
                      No RUM data yet
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Cron job performance (last 24 hours)</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            "Loading…"
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Job</TableHead>
                  <TableHead className="text-right">Runs</TableHead>
                  <TableHead className="text-right">Failures</TableHead>
                  <TableHead className="text-right">Average</TableHead>
                  <TableHead>Last</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cronStats.map((r) => (
                  <TableRow key={r.job_name}>
                    <TableCell className="font-mono text-xs">
                      {r.job_name}
                    </TableCell>
                    <TableCell className="text-right">{r.runs}</TableCell>
                    <TableCell className="text-right">
                      {r.failures > 0 ? (
                        <Badge variant="destructive">{r.failures}</Badge>
                      ) : (
                        "0"
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {r.avg != null ? `${r.avg}ms` : "—"}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          r.last_status === "failed"
                            ? "destructive"
                            : r.last_status === "succeeded"
                              ? "outline"
                              : "secondary"
                        }
                      >
                        {r.last_status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
                {cronStats.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="text-center text-muted-foreground"
                    >
                      No scheduled jobs found
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default AdminPerformancePage;
