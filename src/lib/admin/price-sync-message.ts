import type { PriceSyncRequestResult } from "@/api/supabase/priceSync.api";
import { getProviderName } from "@/constants/providers";
import { formatTime } from "@/lib/os/format";

/** What a request for a price sync did, in words. Never claims a sync ran. */
export function describeSyncRequest(result: PriceSyncRequestResult): {
  ok: boolean;
  message: string;
} {
  const queued = result.queued.map((q) => {
    const name = getProviderName(q.provider_id);
    const span =
      q.jobs > 1
        ? `${q.jobs} requests from ${formatTime(q.first_run_at)} to ${formatTime(q.last_run_at)}`
        : `request at ${formatTime(q.first_run_at)}`;
    return `${name}: ${span}.`;
  });
  const skipped = result.skipped.map(
    (s) => `${getProviderName(s.provider_id)}: ${s.reason}`,
  );
  const lines = [
    ...queued,
    ...(result.feeds_refreshing && queued.length
      ? [
          "Shopify feeds are being fetched first, so those providers start in two minutes.",
        ]
      : []),
    ...skipped,
  ];
  return { ok: queued.length > 0, message: lines.join(" ") };
}
