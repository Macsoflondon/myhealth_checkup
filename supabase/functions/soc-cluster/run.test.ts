// The deployed job against a fake database: which incidents it closes, whom it
// emails, and what it answers when it could not read a source.
import { assertEquals, assertMatch } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  SERVICE_KEY,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";

const handler = await captureHandler(() => import("./index.ts"));
const ago = (hours: number) =>
  new Date(Date.now() - hours * 3_600_000).toISOString();

interface Count {
  source: string;
  entity: string;
  signals: number;
}

interface World {
  incidents?: Array<Record<string, unknown>>;
  /** Function name to hours since it last worked. */
  worked?: Record<string, number>;
  edgeFailures?: Array<Record<string, unknown>>;
  /** Ids of log rows whose call was refused. */
  refused?: string[];
  unreadable?: string;
  /** Emails each hourly budget still allows. All of them when not given. */
  emailsLeft?: number;
  /** What the database counts for the last hour and the last seven days. */
  counts?: { hour: Count[]; week: Count[] };
}

async function run(world: World) {
  const closed: Array<Record<string, unknown>> = [];
  const events: Array<Record<string, unknown>> = [];
  const mails: Array<Record<string, unknown>> = [];
  const created: Array<Record<string, unknown>> = [];
  /** The order each table was read in, and the windows the counts were asked for. */
  const orders: Record<string, Set<string>> = {};
  const windows: number[] = [];
  /** Emails asked of each budget, by its counter's name. */
  const spent: Record<string, number> = {};
  let budget = "";
  let result: { status: number; body: Record<string, unknown> } | undefined;
  await withFakeSupabase(
    {},
    async () => {
      const fake = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        const body = ["POST", "PATCH"].includes(request.method)
          ? ((await request
              .clone()
              .json()
              .catch(() => null)) as Record<string, unknown>)
          : null;
        if (
          body &&
          url.pathname.endsWith("/soc_incidents") &&
          request.method === "PATCH"
        )
          closed.push({ id: url.searchParams.get("id"), ...body });
        if (body && url.pathname.endsWith("/rpc/rate_limit_hit")) {
          budget = String(body["p_endpoint"]);
          spent[budget] = (spent[budget] ?? 0) + 1;
        }
        if (body && url.pathname.endsWith("/soc_incident_events"))
          events.push(body);
        if (body && url.pathname.endsWith("/security-alert-notify"))
          mails.push(body);
        if (
          body &&
          url.pathname.endsWith("/soc_incidents") &&
          request.method === "POST"
        )
          created.push(body);
        // The sweep of broken link alerts is another module's read.
        if (
          request.method === "GET" &&
          url.pathname.startsWith("/rest/v1/") &&
          !url.searchParams.has("alert_type")
        ) {
          const table = url.pathname.split("/").at(-1) ?? "";
          (orders[table] ??= new Set()).add(
            `${url.searchParams.get("order")} limit ${url.searchParams.get("limit")}`,
          );
        }
        if (
          body &&
          url.pathname.endsWith("/rpc/soc_signal_counts") &&
          world.unreadable !== "soc_signal_counts"
        ) {
          const hours = Math.round(
            (Date.now() - Date.parse(String(body["p_since"]))) / 3_600_000,
          );
          windows.push(hours);
          return Response.json(
            hours <= 1
              ? (world.counts?.hour ?? [])
              : (world.counts?.week ?? []),
          );
        }
        return await fake(input, init);
      };
      const response = await handler(
        new Request("https://test.local/soc-cluster", {
          method: "POST",
          headers: { Authorization: `Bearer ${SERVICE_KEY}` },
        }),
      );
      result = { status: response.status, body: await response.json() };
    },
    {},
    (url, method) => {
      const table = url.pathname.split("/").at(-1);
      const filter = (name: string) => url.searchParams.get(name);
      if (table === "rate_limit_hit")
        return Response.json(
          (spent[budget] ?? 0) <=
            (world.emailsLeft ?? Number.POSITIVE_INFINITY),
        );
      if (table === world.unreadable)
        return Response.json({ message: "timeout" }, { status: 500 });
      if (table === "edge_function_logs" && method === "GET") {
        if (filter("http_status")?.startsWith("in."))
          return Response.json(
            (world.refused ?? [])
              .filter((id) => filter("id")?.includes(id))
              .map((id) => ({ id })),
          );
        if (filter("status") !== "eq.success")
          return Response.json(world.edgeFailures ?? []);
        assertEquals(filter("http_status"), "lt.400");
        const hours = world.worked?.[filter("function_name")?.slice(3) ?? ""];
        return Response.json(hours === undefined ? [] : [{ at: ago(hours) }]);
      }
      if (table === "soc_incidents" && method === "GET")
        return Response.json(
          filter("severity") === "neq.critical"
            ? (world.incidents ?? []).filter(
                (row) => row["severity"] !== "critical",
              )
            : (world.incidents ?? []).filter(
                (row) =>
                  filter("entity") === `eq.${row["entity"]}` &&
                  filter("status")?.includes("open"),
              ),
        );
      if (table === "soc_incidents" && method === "PATCH")
        return Response.json([{ id: filter("id") }]);
      if (table === "soc_incidents" && method === "POST")
        return Response.json({ id: "new-incident" }, { status: 201 });
      return null;
    },
  );
  return { ...result!, closed, events, mails, created, orders, windows };
}

const incident = (
  id: string,
  source: string,
  entity: string,
  severity: string,
  hours: number,
) => ({
  id,
  source,
  entity,
  severity,
  cluster_key: `${source}::${entity}::x`,
  signal_count: 1,
  sample_signal_ids: ["old"],
  last_seen_at: ago(hours),
});

Deno.test(
  "incidents whose cause stopped close with a note; a failing function, a burst of refused calls and an open alert stay",
  async () => {
    const result = await run({
      incidents: [
        incident("sync", "edge-function", "mhc-page-scrape", "high", 30),
        incident(
          "still-failing",
          "edge-function",
          "mhc-lml-scrape",
          "medium",
          30,
        ),
        {
          ...incident("probed", "edge-function", "mhc-page-scrape", "high", 30),
          sample_signal_ids: ["refused-1"],
        },
        incident("broken-link", "scraper-alert", "x:broken_url", "medium", 900),
        incident("denied", "protected-call", "203.0.113.9", "medium", 80),
        incident("denied-burst", "protected-call", "203.0.113.10", "high", 900),
      ],
      worked: { "mhc-page-scrape": 0.3, "mhc-lml-scrape": 40 },
      refused: ["refused-1"],
    });
    assertEquals(
      [result.status, result.body["incidents_auto_resolved"]],
      [200, 2],
    );
    assertEquals(
      result.closed.map((row) => [
        row["id"],
        row["status"],
        row["resolution_note"],
      ]),
      [
        [
          "eq.sync",
          "resolved",
          "Closed automatically: nothing new for 24 hours, and it has worked since.",
        ],
        [
          "eq.denied",
          "resolved",
          "Closed automatically: no new signal for 72 hours.",
        ],
      ],
    );
    assertEquals(
      result.closed.some((row) => "resolved_by" in row),
      false,
    );
    assertEquals(
      result.events.map((row) => [
        row["incident_id"],
        row["event_type"],
        row["actor_id"],
      ]),
      [
        ["sync", "note", null],
        ["denied", "note", null],
      ],
    );
    assertEquals(
      (result.events[0]?.["detail"] as Record<string, unknown>)["automatic"],
      true,
    );
  },
);

Deno.test(
  "a source that cannot be read is an error, and nothing is closed on half a picture",
  async () => {
    for (const unreadable of ["csp_reports", "role_audit_log"]) {
      const result = await run({
        unreadable,
        incidents: [
          incident("denied", "protected-call", "203.0.113.9", "medium", 80),
        ],
      });
      assertEquals(result.status, 500);
      assertEquals(
        result.body["error"],
        `Signals could not be read from ${unreadable}.`,
      );
      assertEquals(result.closed, []);
    }
  },
);

const failure = (extra: Record<string, unknown>) => ({
  id: "new",
  function_name: "encrypt-sensitive-data",
  status: "error",
  error_message: "It had a fault and gave no reason.",
  http_status: 500,
  triggered_by: "public",
  created_at: ago(0.1),
  ...extra,
});

Deno.test(
  "a new high incident is emailed, a failed scheduled job is not emailed twice",
  async () => {
    const visitor = await run({ edgeFailures: [failure({})] });
    assertEquals(
      visitor.mails.map((mail) => mail["subject"]),
      ["[MHC] Edge function failure · encrypt-sensitive-data"],
    );
    const job = await run({
      edgeFailures: [
        failure({
          function_name: "promote-provider-tests",
          triggered_by: "cron",
        }),
      ],
    });
    assertEquals([job.body["incidents_created"], job.mails], [1, []]);
  },
);

Deno.test("an open incident that becomes high is emailed once", async () => {
  const open = (severity: string) => [
    incident("known", "edge-function", "encrypt-sensitive-data", severity, 1),
  ];
  const rising = await run({
    incidents: open("medium"),
    edgeFailures: [failure({})],
  });
  assertEquals([rising.body["incidents_updated"], rising.mails.length], [1, 1]);
  const already = await run({
    incidents: open("high"),
    edgeFailures: [failure({})],
  });
  assertEquals(
    [already.body["incidents_updated"], already.mails.length],
    [1, 0],
  );
});

Deno.test(
  "every source is read newest first, and the two counts come from the database",
  async () => {
    const result = await run({});
    assertEquals(result.status, 200);
    assertEquals(
      Object.fromEntries(
        [
          "protected_call_log",
          "scraper_alerts",
          "operational_alerts",
          "edge_function_logs",
          "cron_run_log",
          "csp_reports",
          "role_audit_log",
        ].map((table) => [table, [...(result.orders[table] ?? [])].sort()]),
      ),
      {
        protected_call_log: ["created_at.desc limit 1000"],
        scraper_alerts: ["created_at.desc limit 1000"],
        operational_alerts: ["last_seen_at.desc limit 1000"],
        edge_function_logs: ["created_at.desc limit 1000"],
        cron_run_log: ["started_at.desc limit 1000"],
        csp_reports: ["received_at.desc limit 1000"],
        role_audit_log: ["created_at.desc limit 50"],
      },
    );
    // One hour and seven days, and the sources are read once, not three times.
    assertEquals(result.windows, [1, 168]);
  },
);

Deno.test(
  "a surge is judged on the database's counts, not on the rows one read returns",
  async () => {
    const steady = [{ source: "csp", entity: "script-src-elem", signals: 30 }];
    // 5,040 in the week is 30 an hour: an ordinary hour, though one read of
    // the week would have held 1,000 of them and called it a surge.
    const ordinary = await run({
      counts: {
        hour: steady,
        week: [{ source: "csp", entity: "script-src-elem", signals: 5040 }],
      },
    });
    assertEquals(
      [ordinary.status, ordinary.body["anomalies"], ordinary.created],
      [200, 0, []],
    );
    // The same hour after a quiet week is one.
    const surge = await run({ counts: { hour: steady, week: steady } });
    assertEquals([surge.body["anomalies"], surge.created.length], [1, 1]);
    assertMatch(
      String(surge.created[0]?.["cluster_key"]),
      /^anomaly::csp::script-src-elem::\d{4}-\d+-\d+T\d+$/,
    );
  },
);

Deno.test(
  "counts that cannot be read are an error, like any other source",
  async () => {
    const result = await run({ unreadable: "soc_signal_counts" });
    assertEquals(
      [result.status, result.body["error"]],
      [500, "Signals could not be read from soc_signal_counts."],
    );
  },
);

Deno.test(
  "a function that threw opens a high incident and is emailed",
  async () => {
    const thrown = await run({
      edgeFailures: [
        failure({ http_status: null, error_message: "TypeError: x is null" }),
      ],
    });
    assertEquals(
      thrown.created.map((row) => [row["severity"], row["summary"]]),
      [["high", "TypeError: x is null"]],
    );
    assertEquals(thrown.mails.length, 1);
  },
);

Deno.test("a source with more rows than one read is named", async () => {
  const many = Array.from({ length: 1000 }, (_, n) =>
    failure({ id: `row-${n}`, created_at: ago(0.5 + n / 10_000) }),
  );
  const result = await run({ edgeFailures: many });
  assertEquals(
    [result.status, result.body["capped_sources"]],
    [200, ["edge_function_logs"]],
  );
  assertEquals((await run({})).body["capped_sources"], undefined);
});

Deno.test(
  "a flood of CSP reports opens a medium incident and sends no email",
  async () => {
    // One address may store 200 reports an hour, and there are many addresses.
    for (const signals of [5, 19, 20, 5000]) {
      const hour = [{ source: "csp", entity: "img-src", signals }];
      const flood = await run({ counts: { hour, week: hour } });
      assertEquals(
        flood.created.map((row) => row["severity"]),
        ["medium"],
        String(signals),
      );
      assertEquals(flood.mails, []);
    }
    // A surge of our own failures is still critical, and emailed.
    const hour = [{ source: "edge-function", entity: "f", signals: 20 }];
    const own = await run({ counts: { hour, week: hour } });
    assertEquals(
      [own.created[0]?.["severity"], own.mails.length],
      ["critical", 1],
    );
  },
);

Deno.test(
  "incident emails share an hourly budget, and one held back is on record",
  async () => {
    const failures = Array.from({ length: 5 }, (_, n) =>
      failure({ id: `row-${n}`, function_name: `f${n}` }),
    );
    const result = await run({ edgeFailures: failures, emailsLeft: 2 });
    assertEquals(
      [
        result.status,
        result.created.length,
        result.mails.length,
        result.body["emails_held_back"],
      ],
      [200, 5, 2, 3],
    );
    const notes = result.events
      .map((event) => (event["detail"] as { note?: string }).note)
      .filter((note) => note?.startsWith("No email was sent"));
    assertEquals(notes.length, 3);
    // With no email to send the budget is not touched.
    assertEquals((await run({})).body["emails_held_back"], undefined);
  },
);

Deno.test(
  "refused calls from many networks cannot use up the emails about our own failures",
  async () => {
    // Twelve networks, each with a burst: more than one budget holds.
    const hour = Array.from({ length: 12 }, (_, n) => ({
      source: "protected-call",
      entity: `network:${n}`,
      signals: 10,
    }));
    const own = { source: "edge-function", entity: "f", signals: 20 };
    const result = await run({
      counts: { hour: [...hour, own], week: [] },
      emailsLeft: 10,
    });
    assertEquals(result.created.length, 13);
    assertEquals(result.body["emails_held_back"], 2);
    assertEquals(
      result.mails.filter((mail) =>
        String(mail["subject"]).includes("edge-function"),
      ).length,
      1,
    );
  },
);
