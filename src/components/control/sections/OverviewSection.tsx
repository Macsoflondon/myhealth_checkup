import { useEffect, useState } from "react";
import {
  fetchPlatformOverview,
  type PlatformOverview,
} from "@/api/supabase/control.api";
import { SectionShell, StatCard, HealthDot } from "../SectionShell";
import { Loader2 } from "lucide-react";

export default function OverviewSection() {
  const [data, setData] = useState<PlatformOverview | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const overview = await fetchPlatformOverview();
        if (cancelled) return;
        setData(overview);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const healthScore = (() => {
    if (!data) return null;
    let score = 100;
    if (data.failedScrapes > 0) score -= Math.min(30, data.failedScrapes * 5);
    if (data.openAlerts > 0) score -= Math.min(30, data.openAlerts * 4);
    if (data.recentScrapes === 0) score -= 10;
    return Math.max(0, score);
  })();

  const healthState: "idle" | "good" | "warn" | "bad" =
    healthScore == null
      ? "idle"
      : healthScore >= 85
        ? "good"
        : healthScore >= 60
          ? "warn"
          : "bad";

  return (
    <SectionShell title="Executive overview">
      {loading ? (
        <div className="flex items-center gap-2 text-muted-foreground text-sm py-12">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading metrics…
        </div>
      ) : (
        <>
          <div className="rounded-2xl border bg-card p-6 flex items-center justify-between mb-6">
            <div>
              <div className="text-xs uppercase tracking-wider text-muted-foreground font-medium">
                Platform Health Score
              </div>
              <div className="mt-1 flex items-center gap-3">
                <HealthDot state={healthState} />
                <span className="text-4xl font-semibold tabular-nums">
                  {healthScore}
                  <span className="text-xl text-muted-foreground">/100</span>
                </span>
              </div>
            </div>
            <div className="text-right text-xs text-muted-foreground">
              <div>Last scrape</div>
              <div className="mt-1 text-foreground tabular-nums">
                {data?.lastScrapeAt
                  ? new Date(data.lastScrapeAt).toLocaleString()
                  : "—"}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <StatCard label="Providers" value={data?.providers ?? 0} />
            <StatCard label="Tests (master)" value={data?.tests ?? 0} />
            <StatCard label="Provider mappings" value={data?.mappings ?? 0} />
            <StatCard label="Scrapes (24h)" value={data?.recentScrapes ?? 0} />
            <StatCard
              label="Failed scrapes (24h)"
              value={data?.failedScrapes ?? 0}
              tone={data && data.failedScrapes > 0 ? "bad" : "good"}
            />
            <StatCard
              label="Open alerts"
              value={data?.openAlerts ?? 0}
              tone={data && data.openAlerts > 0 ? "warn" : "good"}
            />
          </div>
        </>
      )}
    </SectionShell>
  );
}
