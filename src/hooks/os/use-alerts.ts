import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  fetchAlertPage,
  fetchAlertTotals,
  setAlertAcknowledged,
} from "@/api/supabase/alerts.api";
import { recorded } from "@/api/supabase/auditTrail.api";
import { usePagedRead } from "./use-paged-read";
import { errorText } from "@/lib/admin/read-error";
import { edgeInvoke } from "@/lib/edgeInvoke";

const ALERTS_KEY = ["control", "alerts"] as const;

export const useAlertTotals = () =>
  useQuery({
    queryKey: [...ALERTS_KEY, "totals"],
    queryFn: fetchAlertTotals,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

const ALERTS_A_PAGE = 50;

export const useAlertList = (acknowledged: boolean) =>
  usePagedRead([...ALERTS_KEY, "list", acknowledged], (before) =>
    fetchAlertPage(acknowledged, before, ALERTS_A_PAGE),
  );

/** Puts an acknowledged alert back on the open list. */
export function useReopenAlert() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => setAlertAcknowledged(id, false),
    onSuccess: () => toast.success("Alert reopened"),
    onError: (error) =>
      toast.error("The alert was not reopened", {
        description: errorText(error),
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["control"] }),
  });
}

/**
 * Each settles by reading every Crux Control figure again: alerts feed several.
 * The message that confirms it carries Undo, which reopens that one alert.
 */
export function useAcknowledgeAlert() {
  const queryClient = useQueryClient();
  const reopen = useReopenAlert();
  return useMutation({
    mutationFn: (id: string) => setAlertAcknowledged(id, true),
    onSuccess: (_, id) =>
      toast.success("Alert acknowledged", {
        action: { label: "Undo", onClick: () => reopen.mutate(id) },
      }),
    onError: (error) =>
      toast.error("The alert was not acknowledged", {
        description: errorText(error),
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["control"] }),
  });
}

/** Compares each provider's listed tests with the number expected of it. */
export function useCheckTestCounts() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const answer = await recorded(
        "test_counts_checked",
        "Every provider",
        () =>
          edgeInvoke<{
            providers_checked?: number;
            alerts_inserted?: number;
          }>("scraper-health-check"),
      );
      if (typeof answer?.providers_checked !== "number")
        throw new Error("The check answered without a result.");
      return {
        checked: answer.providers_checked,
        raised: answer.alerts_inserted ?? 0,
      };
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["control"] }),
  });
}
