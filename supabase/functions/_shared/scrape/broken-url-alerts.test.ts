import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  acknowledgeBrokenUrlAlertsFor,
  alertsForDelistedTests,
  brokenUrlAlertTestName,
  closeAlertsForDelistedTests,
} from "./broken-url-alerts.ts";

const msg = (name: string, issue = "redirected away from product") =>
  `URL check failed (${issue}) for ${name}`;

Deno.test("the test name is read from the end of a broken_url message", () => {
  assertEquals(brokenUrlAlertTestName(msg("Ferritin")), "Ferritin");
  assertEquals(
    brokenUrlAlertTestName(msg("Vitamin D (25 OH)", "HTTP 404")),
    "Vitamin D (25 OH)",
  );
  assertEquals(
    brokenUrlAlertTestName(msg("Women’s Health for Life")),
    "Women’s Health for Life",
  );
  for (const other of [
    "lola-health: price sync saw no products in the last 24 hours",
    "",
    null,
    undefined,
  ])
    assertEquals(brokenUrlAlertTestName(other), null);
});

Deno.test(
  "an alert closes only when its test is stored and no copy is active",
  () => {
    const alerts = [
      { id: "1", provider_id: "lola-health", message: msg("Ferritin") },
      { id: "2", provider_id: "lola-health", message: msg("Testosterone") },
      { id: "3", provider_id: "lola-health", message: msg("Unknown Test") },
      { id: "4", provider_id: "randox", message: msg("Ferritin") },
      { id: "5", provider_id: "lola-health", message: "something else" },
      { id: "6", provider_id: "lola-health", message: msg("Magnesium") },
    ];
    const tests = [
      { provider_id: "lola-health", test_name: "Ferritin", is_active: false },
      // Still active: the link is broken but the test is listed, so it stays open.
      {
        provider_id: "lola-health",
        test_name: "Testosterone",
        is_active: true,
      },
      // Same name at another provider is a different test.
      { provider_id: "randox", test_name: "Ferritin", is_active: true },
      // One inactive duplicate and one active row: still listed.
      { provider_id: "lola-health", test_name: "Magnesium", is_active: false },
      { provider_id: "lola-health", test_name: "Magnesium", is_active: true },
    ];
    assertEquals(alertsForDelistedTests(alerts, tests), ["1"]);
  },
);

interface Call {
  table: string;
  op: string;
  filters: Array<[string, string, unknown]>;
  patch?: unknown;
}

/** A tiny stand-in for the query builder: records calls, answers from `tables`. */
function fakeDb(tables: Record<string, Array<Record<string, unknown>>>) {
  const calls: Call[] = [];
  const from = (table: string) => {
    const call: Call = { table, op: "select", filters: [] };
    calls.push(call);
    const run = () => {
      let rows = tables[table] ?? [];
      for (const [kind, column, value] of call.filters)
        rows = rows.filter((row) =>
          kind === "eq"
            ? row[column] === value
            : (value as unknown[]).includes(row[column]),
        );
      if (call.op === "update")
        for (const row of rows) Object.assign(row, call.patch);
      return { data: rows.map((row) => ({ ...row })), error: null };
    };
    const builder = {
      select: () => builder,
      update: (patch: unknown) => (
        (call.op = "update"),
        (call.patch = patch),
        builder
      ),
      eq: (column: string, value: unknown) => (
        call.filters.push(["eq", column, value]),
        builder
      ),
      in: (column: string, value: unknown[]) => (
        call.filters.push(["in", column, value]),
        builder
      ),
      limit: () => builder,
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve(run()).then(resolve),
    };
    return builder;
  };
  return { db: { from }, calls, tables };
}

const seed = () =>
  fakeDb({
    scraper_alerts: [
      {
        id: "1",
        provider_id: "lola-health",
        alert_type: "broken_url",
        acknowledged: false,
        message: msg("Ferritin"),
      },
      {
        id: "2",
        provider_id: "lola-health",
        alert_type: "broken_url",
        acknowledged: false,
        message: msg("Testosterone"),
      },
      {
        id: "3",
        provider_id: "lola-health",
        alert_type: "below_floor",
        acknowledged: false,
        message: msg("Ferritin"),
      },
      {
        id: "4",
        provider_id: "randox",
        alert_type: "broken_url",
        acknowledged: false,
        message: msg("Ferritin"),
      },
      {
        id: "5",
        provider_id: "lola-health",
        alert_type: "broken_url",
        acknowledged: true,
        message: msg("Ferritin"),
      },
    ],
    provider_tests: [
      { provider_id: "lola-health", test_name: "Ferritin", is_active: false },
      {
        provider_id: "lola-health",
        test_name: "Testosterone",
        is_active: true,
      },
      { provider_id: "randox", test_name: "Ferritin", is_active: false },
    ],
  });

const openIds = (tables: Record<string, Array<Record<string, unknown>>>) =>
  (tables["scraper_alerts"] ?? [])
    .filter((a) => a["acknowledged"] === false)
    .map((a) => a["id"]);

Deno.test(
  "a sync that delists a test closes that test's open broken_url alerts",
  async () => {
    const { db, tables } = seed();
    assertEquals(
      await acknowledgeBrokenUrlAlertsFor(db, "lola-health", "Ferritin"),
      1,
    );
    // Another provider, another alert type and another test are untouched.
    assertEquals(openIds(tables), ["2", "3", "4"]);
    const closed = (tables["scraper_alerts"] ?? []).find(
      (a) => a["id"] === "1",
    );
    assertEquals(typeof closed?.["acknowledged_at"], "string");
    assertEquals(
      await acknowledgeBrokenUrlAlertsFor(db, "lola-health", null),
      0,
    );
    assertEquals(
      await acknowledgeBrokenUrlAlertsFor(db, "lola-health", "Not Stored"),
      0,
    );
  },
);

Deno.test(
  "the sweep closes alerts for every delisted test, whichever job delisted it",
  async () => {
    const { db, tables } = seed();
    assertEquals(await closeAlertsForDelistedTests(db), 2);
    assertEquals(openIds(tables), ["2", "3"]);
    // Nothing left to close on the next run.
    assertEquals(await closeAlertsForDelistedTests(db), 0);
  },
);
