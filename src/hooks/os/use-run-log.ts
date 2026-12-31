import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { recorded } from "@/api/supabase/auditTrail.api";
import { fetchImageCheck } from "@/api/supabase/imageCheck.api";
import {
  fetchPageReads,
  fetchPriceSyncRuns,
  fetchRunLog,
  startLinkCheck,
  type RunLogTrigger,
} from "@/api/supabase/runLog.api";
import { isWorking } from "@/lib/admin/link-check";
import { runPromotion } from "@/lib/admin/promotion.functions";
import { controlKeys } from "./use-control-figures";

const MINUTE = 60_000;
const every = (interval: number) => ({
  staleTime: interval / 2,
  refetchInterval: interval,
  refetchOnWindowFocus: true,
});
const runLogKey = (trigger: RunLogTrigger) =>
  ["control", "run-log", trigger] as const;

export const usePriceSyncRuns = () =>
  useQuery({
    queryKey: ["control", "price-sync-runs"],
    queryFn: () => fetchPriceSyncRuns(),
    ...every(MINUTE),
  });

export const usePageReads = () =>
  useQuery({
    queryKey: ["control", "page-reads"],
    queryFn: () => fetchPageReads(),
    ...every(5 * MINUTE),
  });

/** The newest runs. Looks every five seconds while one can still finish. */
export const useRunLog = (trigger: RunLogTrigger) =>
  useQuery({
    queryKey: runLogKey(trigger),
    queryFn: () => fetchRunLog(trigger),
    ...every(MINUTE),
    refetchInterval: (query) => {
      const newest = query.state.data?.[0];
      return newest && isWorking(newest) ? 5_000 : MINUTE;
    },
  });

export function useStartLinkCheck() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      recorded("link_check_started", "Every listed test", startLinkCheck),
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: runLogKey("url-verification"),
      }),
  });
}

/** Goes through the admin server path: the job accepts the service role only. */
export function useRunPromotion() {
  const queryClient = useQueryClient();
  const run = useServerFn(runPromotion);
  return useMutation({
    mutationFn: () => run(),
    onSettled: () => {
      for (const queryKey of [
        runLogKey("promote-provider-tests"),
        controlKeys.health,
      ])
        void queryClient.invalidateQueries({ queryKey });
    },
  });
}

export const useImageCheck = () =>
  useQuery({
    queryKey: ["control", "image-check"],
    queryFn: fetchImageCheck,
    staleTime: 5 * MINUTE,
  });
