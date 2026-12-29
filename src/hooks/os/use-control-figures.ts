import { useQuery } from "@tanstack/react-query";
import {
  fetchFunctionStats,
  fetchLiveMetrics,
  fetchPlatformHealth,
  fetchPriceChanges,
  fetchSocSummary,
} from "@/api/supabase/control-figures.api";
import {
  fetchCronOverview,
  fetchWebVitalsSummary,
} from "@/api/supabase/control.api";
import { fetchBiomarkerGaps } from "@/api/supabase/biomarkerAudit.api";

const SECOND = 1_000;
const MINUTE = 60 * SECOND;

// A refetch interval stops while the browser tab is hidden. refetchOnWindowFocus
// makes the figures current again as soon as it is looked at.
const live = (every: number) => ({
  staleTime: every / 2,
  refetchInterval: every,
  refetchOnWindowFocus: true,
});

export const controlKeys = {
  health: ["control", "platform-health"] as const,
  soc: ["control", "soc-summary"] as const,
};

/** Every health check, open incidents and the catalogue's size. */
export const usePlatformHealth = () =>
  useQuery({
    queryKey: controlKeys.health,
    queryFn: fetchPlatformHealth,
    ...live(MINUTE),
  });

/** Every scheduled job with its last 24 hours, as pg_cron saw them. */
export const useCronOverview = () =>
  useQuery({
    queryKey: ["control", "cron-overview"],
    queryFn: fetchCronOverview,
    ...live(MINUTE),
  });

/** Calls, failures and timings per server function, counted in the database. */
export const useFunctionStats = (hours: number) =>
  useQuery({
    queryKey: ["control", "function-stats", hours],
    queryFn: () => fetchFunctionStats(hours),
    ...live(MINUTE),
  });

export const useSocSummary = (days: number) =>
  useQuery({
    queryKey: [...controlKeys.soc, days],
    queryFn: () => fetchSocSummary(days),
    ...live(MINUTE),
  });

export const LIVE_METRICS_SECONDS = 30;

export const useLiveMetrics = () =>
  useQuery({
    queryKey: ["control", "live-metrics"],
    queryFn: fetchLiveMetrics,
    ...live(LIVE_METRICS_SECONDS * SECOND),
  });

export const usePriceChanges = (days: number) =>
  useQuery({
    queryKey: ["control", "price-changes", days],
    queryFn: () => fetchPriceChanges(days),
    ...live(5 * MINUTE),
  });

/** The routes with the most poor page loads. Summarised by whole days. */
export const useWebVitals = (days: number) =>
  useQuery({
    queryKey: ["control", "web-vitals", days],
    queryFn: () => fetchWebVitalsSummary(days, 40),
    ...live(5 * MINUTE),
  });

export const useBiomarkerGaps = () =>
  useQuery({
    queryKey: ["control", "biomarker-gaps"],
    queryFn: fetchBiomarkerGaps,
    staleTime: MINUTE,
  });
