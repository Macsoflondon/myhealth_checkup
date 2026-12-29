// The deployed job against a fake database: which incidents it closes, whom it
// emails, and what it answers when it could not read a source.
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  SERVICE_KEY,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";

const handler = await captureHandler(() => import("./index.ts"));
const ago = (hours: number) =>
  new Date(Date.now() - hours * 3_600_000).toISOString();

interface World {
  incidents?: Array<Record<string, unknown>>;
  /** Function name to hours since it last worked. */
  worked?: Record<string, number>;
  edgeFailures?: Array<Record<string, unknown>>;
  /** Ids of log rows whose call was refused. */
  refused?: string[];
  unreadable?: string;
}

async function run(world: World) {
  const closed: Array<Record<string, unknown>> = [];
  const events: Array<Record<string, unknown>> = [];
  const mails: Array<Record<string, unknown>> = [];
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
        if (body && url.pathname.endsWith("/soc_incident_events"))
          events.push(body);
        if (body && url.pathname.endsWith("/security-alert-notify"))
          mails.push(body);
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
  return { ...result!, closed, events, mails };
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
  error_message: "HTTP 500",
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
