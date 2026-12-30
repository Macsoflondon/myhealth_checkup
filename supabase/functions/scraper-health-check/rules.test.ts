import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  canonicalProvider,
  noProductsAlert,
  oneJobPerProvider,
  sortAlerts,
  type AlertRow,
} from "./rules.ts";

Deno.test("aliases map to the real provider", () => {
  assertEquals(canonicalProvider("randox-health"), "randox");
  assertEquals(canonicalProvider("goodbody"), "goodbody-clinic");
  assertEquals(canonicalProvider("medichecks-firecrawl"), "medichecks");
  assertEquals(canonicalProvider("lola-health"), "lola-health");
});

Deno.test("each real provider is checked once, preferring its own row", () => {
  const jobs = [
    { provider_id: "randox-health", n: 1 },
    { provider_id: "medichecks-firecrawl", n: 2 },
    { provider_id: "randox", n: 3 },
    { provider_id: "medichecks", n: 4 },
    { provider_id: "goodbody", n: 5 },
    { provider_id: "lola-health", n: 6 },
    { provider_id: ":providerId", n: 7 },
    { provider_id: null, n: 8 },
  ];
  const picked = oneJobPerProvider(jobs);
  assertEquals(
    picked.map(({ providerId, job }) => [providerId, job.n]).sort(),
    [
      ["goodbody-clinic", 5],
      ["lola-health", 6],
      ["medichecks", 4],
      ["randox", 3],
    ],
  );
});

const alert = (
  provider_id: string,
  alert_type: AlertRow["alert_type"],
): AlertRow => ({
  provider_id,
  alert_type,
  severity: "warning",
  message: "m",
  current_count: 1,
  previous_count: 1,
  expected_min: 1,
});

Deno.test(
  "an open alert of any age, or under an alias, is brought up to date and not repeated",
  () => {
    const { fresh, repeats } = sortAlerts(
      [
        alert("randox", "below_floor"),
        alert("randox", "no_data"),
        alert("lola-health", "scrape_failed"),
        alert("lola-health", "scrape_failed"),
        alert("medichecks", "sudden_drop"),
      ],
      [
        { id: "1", provider_id: "randox", alert_type: "below_floor" },
        { id: "2", provider_id: "randox-health", alert_type: "no_data" },
      ],
    );
    assertEquals(
      fresh.map((a) => `${a.provider_id}|${a.alert_type}`),
      ["lola-health|scrape_failed", "medichecks|sudden_drop"],
    );
    assertEquals(
      repeats.map(({ id, alert: a }) => `${id}|${a.alert_type}`),
      ["1|below_floor", "2|no_data"],
    );
  },
);

Deno.test("no products in 24 hours is a critical scrape_failed alert", () => {
  assertEquals(noProductsAlert("lola-health", 104, 104, 60), {
    provider_id: "lola-health",
    alert_type: "scrape_failed",
    severity: "critical",
    message: "lola-health: price sync saw no products in the last 24 hours",
    current_count: 104,
    previous_count: 104,
    expected_min: 60,
  });
});
