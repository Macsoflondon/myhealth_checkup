import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { recorded } from "@/api/supabase/auditTrail.api";
import {
  fetchPriceSyncStatus,
  requestPriceSync,
} from "@/api/supabase/priceSync.api";
import { providerName } from "@/lib/os/format";
import { describeSyncRequest } from "@/lib/admin/price-sync-message";

// Under "control", so an action elsewhere in Crux Control reads it again.
const STATUS_KEY = ["control", "price-sync-status"] as const;

/** Every provider's last and next sync. Polls faster while a sync is queued. */
export function usePriceSyncStatus() {
  return useQuery({
    queryKey: STATUS_KEY,
    queryFn: fetchPriceSyncStatus,
    staleTime: 0,
    refetchInterval: (query) =>
      (query.state.data ?? []).some((r) => r.queued_jobs > 0) ? 15_000 : 60_000,
  });
}

/** Queues one provider's sync, or every provider's with no argument. */
export function useRequestPriceSync() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (providerId: string | undefined) =>
      recorded(
        "price_sync_requested",
        providerId ? providerName(providerId) : "Every provider",
        () => requestPriceSync(providerId),
      ),
    onSuccess: (result) => {
      const { ok, message } = describeSyncRequest(result);
      if (ok) toast.success("Price sync queued", { description: message });
      else toast.info("Nothing queued", { description: message });
    },
    onError: (err) =>
      toast.error("Price sync not queued", {
        description: err instanceof Error ? err.message : String(err),
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: STATUS_KEY }),
  });
}
