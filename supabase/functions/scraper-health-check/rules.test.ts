import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  countAlerts,
  nameFor,
  canonicalProvider,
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

Deno.test("each alert is a sentence with the provider's name", () => {
  const names = new Map([
    ["randox", "Randox Health"],
    ["sports-blood-tests", "EDGE"],
  ]);
  const said = (
    providerId: string,
    current: number,
    previous: number | null,
    floor: number | null,
    sawProducts = true,
  ) =>
    countAlerts({
      providerId,
      name: nameFor(providerId, names),
      current,
      previous,
      floor,
      sawProducts,
    }).map((a) => [a.alert_type, a.severity, a.message]);
  assertEquals(said("randox", 44, 73, 50), [
    [
      "below_floor",
      "warning",
      "Randox Health has 44 tests listed. We expect at least 50.",
    ],
    [
      "sudden_drop",
      "warning",
      "Randox Health lost 40% of its listed tests, from 73 to 44.",
    ],
  ]);
  assertEquals(said("sports-blood-tests", 0, 12, 10, false), [
    [
      "below_floor",
      "critical",
      "EDGE has 0 tests listed. We expect at least 10.",
    ],
    ["no_data", "critical", "EDGE has no test listed."],
    [
      "sudden_drop",
      "critical",
      "EDGE lost 100% of its listed tests, from 12 to 0.",
    ],
    [
      "scrape_failed",
      "critical",
      "The price sync of EDGE has seen no product for 24 hours.",
    ],
  ]);
  assertEquals(said("randox", 44, 44, 37), []);
  // No record to read a name from: words, never the id.
  assertEquals(nameFor("lola-health", new Map()), "Lola Health");
});
