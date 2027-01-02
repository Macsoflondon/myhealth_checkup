import type {
  PriceSyncRequestResult,
  PriceSyncStatusRow,
} from "@/api/supabase/priceSync.api";
import { getProviderName } from "@/constants/providers";
import { formatInt, formatTime } from "@/lib/os/format";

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

/**
 * What went wrong in a run, from its stored problems: the count, and the one to
 * know first. A run that held its prices back says so after the pages it could
 * not read, as in private.sync_problem().
 */
export function runProblem(errors: unknown): string | null {
  if (!Array.isArray(errors) || errors.length === 0) return null;
  const messages = errors.map((entry: unknown) => {
    const message =
      entry !== null && typeof entry === "object" && "message" in entry
        ? entry.message
        : entry;
    return typeof message === "string" ? message : "no reason stored";
  });
  const held = messages.find((text) => text.includes("no price was written"));
  const main = held ?? messages[0];
  if (messages.length === 1) return main;
  return `${formatInt(messages.length)} problems. ${held ? "The main one" : "First"}: ${main}`;
}

/** "37 tests read, 2 prices changed, 1 new test". */
export function describeCycle(
  cycle: NonNullable<PriceSyncStatusRow["last_cycle"]>,
): string {
  const count = (n: number, one: string, many: string) =>
    `${formatInt(n)} ${n === 1 ? one : many}`;
  return [
    count(cycle.tests_seen, "test read", "tests read"),
    ...(cycle.prices_changed === undefined
      ? []
      : [count(cycle.prices_changed, "price changed", "prices changed")]),
    count(cycle.tests_new, "new test", "new tests"),
  ].join(", ");
}
