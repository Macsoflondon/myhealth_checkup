// Closes broken_url scraper alerts for tests that have been delisted.
//
// scraper_alerts stores no test id, so an alert is matched to a test by its
// provider and the test name at the end of its message, which
// scrape-and-verify writes as "URL check failed (<issue>) for <test name>".
// Keep BROKEN_URL_MESSAGE in step with that function.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

export const BROKEN_URL_MESSAGE = /^URL check failed \(.*?\) for ([\s\S]+)$/;

/** The test name a broken_url alert message refers to, or null. */
export function brokenUrlAlertTestName(
  message: string | null | undefined,
): string | null {
  const name = BROKEN_URL_MESSAGE.exec(message ?? "")?.[1]?.trim();
  return name ? name : null;
}

export interface OpenBrokenUrlAlert {
  id: string;
  provider_id: string;
  message: string | null;
}

export interface TestState {
  provider_id: string;
  test_name: string | null;
  is_active: boolean | null;
}

const key = (provider: string, name: string): string =>
  `${provider}\u0000${name}`;

/**
 * Ids of the open alerts whose test is delisted: at least one stored row has
 * that provider and name, and none of them is active. An alert whose test
 * cannot be found is left open.
 */
export function alertsForDelistedTests(
  alerts: readonly OpenBrokenUrlAlert[],
  tests: readonly TestState[],
): string[] {
  const state = new Map<string, boolean>();
  for (const test of tests) {
    if (!test.test_name) continue;
    const k = key(test.provider_id, test.test_name);
    state.set(k, (state.get(k) ?? false) || test.is_active === true);
  }
  return alerts
    .filter((alert) => {
      const name = brokenUrlAlertTestName(alert.message);
      return name !== null && state.get(key(alert.provider_id, name)) === false;
    })
    .map((alert) => alert.id);
}

// The callers hold clients of different supabase-js versions, so a client is
// taken by the one method used here.
type Db = { from: (table: string) => unknown };
const client = (db: Db): SupabaseClient => db as unknown as SupabaseClient;

async function acknowledge(supabase: Db, ids: string[]): Promise<number> {
  let closed = 0;
  for (let at = 0; at < ids.length; at += 100) {
    const { data, error } = await client(supabase)
      .from("scraper_alerts")
      .update({ acknowledged: true, acknowledged_at: new Date().toISOString() })
      .in("id", ids.slice(at, at + 100))
      .eq("alert_type", "broken_url")
      .eq("acknowledged", false)
      .select("id");
    if (!error) closed += (data ?? []).length;
  }
  return closed;
}

/**
 * Called by a sync in the same run that deactivates a row: closes the open
 * broken_url alerts for that provider and test name. Returns how many closed.
 */
export async function acknowledgeBrokenUrlAlertsFor(
  supabase: Db,
  providerId: string,
  testName: string | null | undefined,
): Promise<number> {
  if (!testName) return 0;
  const { data, error } = await client(supabase)
    .from("scraper_alerts")
    .select("id, provider_id, message")
    .eq("provider_id", providerId)
    .eq("alert_type", "broken_url")
    .eq("acknowledged", false)
    .limit(500);
  if (error) return 0;
  const ids = ((data ?? []) as OpenBrokenUrlAlert[])
    .filter((alert) => brokenUrlAlertTestName(alert.message) === testName)
    .map((alert) => alert.id);
  return ids.length ? await acknowledge(supabase, ids) : 0;
}

/**
 * Called by the link check: closes the open broken_url alerts of tests whose
 * link works again. False when the alerts could not be read.
 */
export async function acknowledgeAlertsForWorkingLinks(
  supabase: Db,
  tests: ReadonlyArray<{ provider_id: string; test_name: string | null }>,
): Promise<boolean> {
  const { data, error } = await client(supabase)
    .from("scraper_alerts")
    .select("id, provider_id, message")
    .eq("alert_type", "broken_url")
    .eq("acknowledged", false)
    .limit(1000);
  if (error) return false;
  const working = new Set(
    tests.flatMap((test) =>
      test.test_name ? [key(test.provider_id, test.test_name)] : [],
    ),
  );
  const ids = ((data ?? []) as OpenBrokenUrlAlert[])
    .filter((alert) => {
      const name = brokenUrlAlertTestName(alert.message);
      return name !== null && working.has(key(alert.provider_id, name));
    })
    .map((alert) => alert.id);
  return ids.length === 0 || (await acknowledge(supabase, ids)) === ids.length;
}

/**
 * Closes every open broken_url alert whose test is now inactive, whichever
 * job delisted it. This covers reconcile_delisted_provider_tests() (the
 * mhc-reconcile-delisted cron job and its 72-hour stale rule), which runs in
 * the database and cannot call a function.
 */
export async function closeAlertsForDelistedTests(
  supabase: Db,
): Promise<number> {
  const { data, error } = await client(supabase)
    .from("scraper_alerts")
    .select("id, provider_id, message")
    .eq("alert_type", "broken_url")
    .eq("acknowledged", false)
    .limit(1000);
  if (error || !data?.length) return 0;
  const alerts = data as OpenBrokenUrlAlert[];
  const namesByProvider = new Map<string, Set<string>>();
  for (const alert of alerts) {
    const name = brokenUrlAlertTestName(alert.message);
    if (!name) continue;
    const names = namesByProvider.get(alert.provider_id) ?? new Set<string>();
    names.add(name);
    namesByProvider.set(alert.provider_id, names);
  }
  const tests: TestState[] = [];
  for (const [provider, names] of namesByProvider) {
    const list = [...names];
    for (let at = 0; at < list.length; at += 50) {
      const { data: rows, error: readError } = await client(supabase)
        .from("provider_tests")
        .select("provider_id, test_name, is_active")
        .eq("provider_id", provider)
        .in("test_name", list.slice(at, at + 50));
      // Without the rows nothing can be shown to be delisted.
      if (readError) return 0;
      tests.push(...((rows ?? []) as TestState[]));
    }
  }
  const ids = alertsForDelistedTests(alerts, tests);
  return ids.length ? await acknowledge(supabase, ids) : 0;
}
