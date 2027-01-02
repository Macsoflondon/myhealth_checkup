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

/** One provider as a run finds it. */
export interface ProviderCount {
  providerId: string;
  /** What a person calls it: the alert is emailed to the owner. */
  name: string;
  current: number;
  previous: number | null;
  floor: number | null;
  /** A price sync saw one of its products in the last 24 hours. */
  sawProducts: boolean;
}

/** An alert is raised when the count falls by this share or more. */
const DROP_SHARE = 0.25;

const tests = (count: number): string =>
  `${count} ${count === 1 ? "test" : "tests"}`;

/** Every alert a provider's count calls for, each a sentence for the owner. */
export function countAlerts(provider: ProviderCount): AlertRow[] {
  const { providerId, name, current, previous, floor, sawProducts } = provider;
  const alert = (
    alert_type: AlertRow["alert_type"],
    severity: AlertRow["severity"],
    message: string,
  ): AlertRow => ({
    provider_id: providerId,
    alert_type,
    severity,
    message,
    current_count: current,
    previous_count: previous,
    expected_min: floor,
  });
  const alerts: AlertRow[] = [];
  if (floor !== null && current < floor)
    alerts.push(
      alert(
        "below_floor",
        current === 0 ? "critical" : "warning",
        `${name} has ${tests(current)} listed. We expect at least ${floor}.`,
      ),
    );
  if (current === 0)
    alerts.push(alert("no_data", "critical", `${name} has no test listed.`));
  if (
    previous !== null &&
    previous > 5 &&
    current <= Math.floor(previous * (1 - DROP_SHARE))
  ) {
    const share = Math.round(((previous - current) / previous) * 100);
    alerts.push(
      alert(
        "sudden_drop",
        share >= 50 ? "critical" : "warning",
        `${name} lost ${share}% of its listed tests, from ${previous} to ${current}.`,
      ),
    );
  }
  if (!sawProducts)
    alerts.push(
      alert(
        "scrape_failed",
        "critical",
        `The price sync of ${name} has seen no product for 24 hours.`,
      ),
    );
  return alerts;
}

/** The provider's name from its record, or its id as words when it has none. */
export function nameFor(
  providerId: string,
  names: ReadonlyMap<string, string>,
): string {
  return (
    names.get(providerId) ??
    providerId.replace(
      /(^|-)([a-z])/g,
      (_, dash: string, letter: string) =>
        `${dash ? " " : ""}${letter.toUpperCase()}`,
    )
  );
}
