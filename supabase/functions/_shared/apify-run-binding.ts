/** Import only datasets recorded by the server's provider dispatcher. */
export function matchesApifyRun(
  row: unknown,
  providerId: string,
  datasetId: string,
  runId?: string,
): boolean {
  if (!row || typeof row !== "object") return false;
  const record = row as Record<string, unknown>;
  if (
    record["provider_id"] !== providerId ||
    record["scraper_function"] !== "apify-scrape-provider"
  )
    return false;
  const metadata = record["metadata"];
  if (!metadata || typeof metadata !== "object") return false;
  const stored = metadata as Record<string, unknown>;
  return (
    stored["apify_dataset_id"] === datasetId &&
    typeof stored["apify_run_id"] === "string" &&
    stored["apify_run_id"].length > 0 &&
    (runId === undefined || stored["apify_run_id"] === runId)
  );
}
