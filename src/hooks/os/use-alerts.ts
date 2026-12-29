import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { acknowledgeAlert, fetchAlerts } from "@/api/supabase/alerts.api";
import { errorText } from "@/lib/admin/read-error";
import { edgeInvoke } from "@/lib/edgeInvoke";

const ALERTS_KEY = ["control", "alerts"] as const;

export const useAlerts = () =>
  useQuery({
    queryKey: ALERTS_KEY,
    queryFn: fetchAlerts,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

/** Each settles by reading every Crux Control figure again: alerts feed several. */
export function useAcknowledgeAlert() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: acknowledgeAlert,
    onSuccess: () => toast.success("Alert acknowledged"),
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
      const answer = await edgeInvoke<{
        providers_checked?: number;
        alerts_inserted?: number;
      }>("scraper-health-check");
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
