/** Runs of the price syncs, the link check and the promotion job. */
import { supabase } from "@/integrations/supabase/client";
import { edgeInvoke } from "@/lib/edgeInvoke";
import {
  summarisePageReads,
  type PageReadRun,
  type PageReads,
} from "@/lib/admin/page-reads";
import { toReadError } from "@/lib/admin/read-error";

export interface PriceSyncRun {
  id: string;
  provider_id: string;
  status: string;
  started_at: string;
  tests_seen: number | null;
  tests_new: number | null;
  tests_deactivated: number | null;
  errors: unknown;
}

// scrape_runs also holds old runs: the first price functions, which no job
// calls, and one ratings refresh (09/11/2026). None is a live price sync.
const PRICE_SYNCS = "mhc-%";

export async function fetchPriceSyncRuns(limit = 20): Promise<PriceSyncRun[]> {
  const { data, error } = await supabase
    .from("scrape_runs")
    .select(
      "id, provider_id, status, started_at, tests_seen, tests_new, tests_deactivated, errors",
    )
    .like("scraper_function", PRICE_SYNCS)
    .order("started_at", { ascending: false })
    .limit(limit);
  if (error) throw toReadError(error);
  return data ?? [];
}

/** A day holds at least two runs of every slice of a provider's pages. */
export async function fetchPageReads(
  now: number = Date.now(),
): Promise<PageReads> {
  const { data, error } = await supabase
    .from("scrape_runs")
    .select(
      "id, provider_id, status, started_at, finished_at, errors, part:metadata->biomarker_check->part, page:metadata->page, batch_index:metadata->batch_index, offset:metadata->offset, pages_read:metadata->pages_read, pages_gone:metadata->pages_gone, pages_unread:metadata->pages_unread, problem_count:metadata->problem_count",
    )
    .like("scraper_function", PRICE_SYNCS)
    .gte("started_at", new Date(now - 86_400_000).toISOString())
    .order("started_at", { ascending: false })
    .limit(1000);
  if (error) throw toReadError(error);
  return summarisePageReads((data ?? []) as unknown as PageReadRun[]);
}

/** Who wrote a scrape_run_log row. */
export type RunLogTrigger = "url-verification" | "promote-provider-tests";

export interface RunLogRow {
  id: string;
  status: string;
  started_at: string;
  completed_at: string | null;
  details: unknown;
}

export async function fetchRunLog(
  trigger: RunLogTrigger,
  limit = 10,
): Promise<RunLogRow[]> {
  const { data, error } = await supabase
    .from("scrape_run_log")
    .select("id, status, started_at, completed_at, details")
    .eq("trigger_source", trigger)
    .order("started_at", { ascending: false })
    .limit(limit);
  if (error) throw toReadError(error);
  return data ?? [];
}

/** Starts the link check. It answers at once; the result is its run log row. */
export const startLinkCheck = () =>
  edgeInvoke<{ started?: boolean; already_running?: boolean }>(
    "scrape-and-verify",
  );
