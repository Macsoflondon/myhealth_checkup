// Pure rules for scraper-health-check, kept free of runtime imports so they
// can be unit-tested.

/** Legacy scraping_jobs identifiers that name the same real provider. */
export const PROVIDER_ALIASES: Record<string, string> = {
  "randox-health": "randox",
  goodbody: "goodbody-clinic",
  "medichecks-firecrawl": "medichecks",
};

export const canonicalProvider = (providerId: string): string =>
  PROVIDER_ALIASES[providerId] ?? providerId;

const VALID_PROVIDER_ID = /^[a-z0-9][a-z0-9-]*$/;

/**
 * One job row per real provider. A row stored under the provider's own
 * identifier wins over an alias row; an alias row is used only when the
 * provider has no row of its own, and later aliases of a provider already
 * chosen in this run are skipped. Malformed identifiers are dropped.
 */
export function oneJobPerProvider<T extends { provider_id: string | null }>(
  jobs: readonly T[],
): Array<{ providerId: string; job: T }> {
  const valid = jobs.filter(
    (job): job is T & { provider_id: string } =>
      typeof job.provider_id === "string" &&
      VALID_PROVIDER_ID.test(job.provider_id),
  );
  const chosen = new Map<string, T>();
  for (const job of valid)
    if (canonicalProvider(job.provider_id) === job.provider_id)
      chosen.set(job.provider_id, job);
  for (const job of valid) {
    const providerId = canonicalProvider(job.provider_id);
    if (!chosen.has(providerId)) chosen.set(providerId, job);
  }
  return Array.from(chosen, ([providerId, job]) => ({ providerId, job }));
}

export interface AlertRow {
  provider_id: string;
  alert_type: "below_floor" | "sudden_drop" | "scrape_failed" | "no_data";
  severity: "info" | "warning" | "critical";
  message: string;
  current_count: number | null;
  previous_count: number | null;
  expected_min: number | null;
}

export const alertKey = (alert: {
  provider_id: string;
  alert_type: string;
}): string => `${canonicalProvider(alert.provider_id)}|${alert.alert_type}`;

export interface OpenAlert {
  id: string;
  provider_id: string;
  alert_type: string;
}

/**
 * New alerts to insert, and open ones to bring up to date. An alert repeats an
 * unacknowledged one of the same provider and type, however old that is. Open
 * alerts stored under an alias count for the real provider.
 */
export function sortAlerts(
  alerts: readonly AlertRow[],
  open: readonly OpenAlert[],
): { fresh: AlertRow[]; repeats: { id: string; alert: AlertRow }[] } {
  const openIds = new Map(open.map((alert) => [alertKey(alert), alert.id]));
  const seen = new Set<string>();
  const fresh: AlertRow[] = [];
  const repeats: { id: string; alert: AlertRow }[] = [];
  for (const alert of alerts) {
    const key = alertKey(alert);
    if (seen.has(key)) continue;
    seen.add(key);
    const id = openIds.get(key);
    if (id) repeats.push({ id, alert });
    else fresh.push(alert);
  }
  return { fresh, repeats };
}

/** Raised when no price sync run saw any product in the last 24 hours. */
export function noProductsAlert(
  providerId: string,
  current: number,
  previous: number | null,
  floor: number | null,
): AlertRow {
  return {
    provider_id: providerId,
    alert_type: "scrape_failed",
    severity: "critical",
    message: `${providerId}: price sync saw no products in the last 24 hours`,
    current_count: current,
    previous_count: previous,
    expected_min: floor,
  };
}
