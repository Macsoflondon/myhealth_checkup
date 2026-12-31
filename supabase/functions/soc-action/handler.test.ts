// What Undo reopens. Needs no network: the database is a fake.
import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  userToken,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";

const handler = await captureHandler(() => import("./index.ts"));
const INCIDENT = "33333333-3333-4333-8333-333333333333";

interface Patch {
  table: string;
  query: Record<string, string>;
  body: Record<string, unknown>;
}

async function act(
  action: string,
  options: {
    source?: string;
    /** The stored events of the incident, newest first. */
    events?: Array<{ detail: Record<string, unknown> }>;
    /** The incident's history cannot be written. */
    historyDown?: boolean;
    /** The alerts cannot be changed. */
    alertsDown?: boolean;
    /** Ids the database says it changed. */
    changed?: string[];
    /** The incident's entity. */
    entity?: string;
    /** Sent as the body in place of the action, as written. */
    rawBody?: string;
  } = {},
) {
  const patches: Patch[] = [];
  const stored: Array<Record<string, unknown>> = [];
  const eventFilters: string[] = [];
  let result: { status: number; body: Record<string, unknown> } | undefined;
  const originalFetch = globalThis.fetch;
  await withFakeSupabase({}, async () => {
    // The helper answers by URL only. Bodies are read here.
    const inner = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      const method =
        init?.method ?? (input instanceof Request ? input.method : "GET");
      const table = url.pathname.replace(/^\/rest\/v1\//, "");
      const bodyText =
        typeof init?.body === "string"
          ? init.body
          : input instanceof Request
            ? await input.clone().text()
            : "";
      if (table === "soc_incidents")
        return Response.json({
          id: INCIDENT,
          source: options.source ?? "scraper-alert",
          entity: options.entity ?? "randox:broken_url",
        });
      if (table === "soc_incident_events" && method === "GET") {
        eventFilters.push(url.searchParams.get("detail->>action") ?? "");
        return Response.json(options.events ?? []);
      }
      if (table === "soc_incident_events" && method === "POST") {
        if (options.historyDown)
          return Response.json({ message: "down" }, { status: 500 });
        stored.push(JSON.parse(bodyText));
        return new Response(null, { status: 201 });
      }
      if (
        (table === "scraper_alerts" || table === "operational_alerts") &&
        method === "PATCH"
      ) {
        if (options.alertsDown)
          return Response.json(
            { message: 'column "secret_column" does not exist' },
            { status: 500 },
          );
        const query = Object.fromEntries(url.searchParams.entries());
        patches.push({ table, query, body: JSON.parse(bodyText) });
        const asked = (query["id"] ?? "")
          .replace(/^in\.\(|\)$/g, "")
          .split(",")
          .map((id) => id.replaceAll('"', ""))
          .filter(Boolean);
        const ids = asked.length > 0 ? asked : (options.changed ?? []);
        return Response.json(ids.map((id) => ({ id })));
      }
      return inner(input, init);
    };
    const response = await handler(
      new Request("https://test.local/soc-action", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${userToken("aal2")}`,
          "content-type": "application/json",
        },
        body:
          options.rawBody ?? JSON.stringify({ incident_id: INCIDENT, action }),
      }),
    );
    result = { status: response.status, body: await response.json() };
  });
  globalThis.fetch = originalFetch;
  return { ...result!, patches, stored, eventFilters };
}

Deno.test("acknowledging records the alerts it closed", async () => {
  const { status, body, patches, stored } = await act(
    "acknowledge_scraper_alerts_for_entity",
    { changed: ["a1", "a2"] },
  );
  assertEquals([status, body.affected], [200, 2]);
  assertEquals(patches[0]?.query["acknowledged"], "eq.false");
  assertEquals((stored[0]?.detail as { ids: string[] }).ids, ["a1", "a2"]);
  // Who closed them and when is written with the change.
  assertEquals(patches[0]?.body["acknowledged"], true);
  assertEquals(typeof patches[0]?.body["acknowledged_by"], "string");
  assertEquals(typeof patches[0]?.body["acknowledged_at"], "string");
});

Deno.test("a provider with colons of its own is matched whole", async () => {
  const { status, patches } = await act(
    "acknowledge_scraper_alerts_for_entity",
    { entity: "ip:2001:db8::1:denied_burst", changed: ["a9"] },
  );
  assertEquals(status, 200);
  assertEquals(patches[0]?.query["provider_id"], "eq.ip:2001:db8::1");
  assertEquals(patches[0]?.query["alert_type"], "eq.denied_burst");
});

Deno.test(
  "an operational alert with no type or name is matched as empty",
  async () => {
    const { status, patches } = await act(
      "resolve_operational_alerts_for_entity",
      {
        source: "operational-alert",
        entity: "cron:?:nightly:sync",
        changed: ["o7"],
      },
    );
    assertEquals(status, 200);
    assertEquals(patches[0]?.query["source"], "eq.cron");
    assertEquals(patches[0]?.query["entity_type"], "is.null");
    assertEquals(patches[0]?.query["entity_name"], "eq.nightly:sync");
    assertEquals(typeof patches[0]?.body["resolved_by"], "string");
  },
);

Deno.test("a body that is not JSON is refused, not a crash", async () => {
  const { status, body, patches } = await act(
    "acknowledge_scraper_alerts_for_entity",
    { rawBody: "{not json" },
  );
  assertEquals(status, 400);
  assertEquals(body.error, "The request body is not valid JSON.");
  assertEquals(patches, []);
});

Deno.test("Undo reopens only the alerts that action closed", async () => {
  const { status, body, patches, eventFilters } = await act(
    "reverse_acknowledge_scraper_alerts_for_entity",
    {
      events: [
        {
          detail: {
            action: "acknowledge_scraper_alerts_for_entity",
            ids: ["a1", "a2"],
          },
        },
      ],
    },
  );
  assertEquals([status, body.affected], [200, 2]);
  assertEquals(eventFilters, ["eq.acknowledge_scraper_alerts_for_entity"]);
  assertEquals(patches.length, 1);
  assertEquals(patches[0]?.body, {
    acknowledged: false,
    acknowledged_by: null,
    acknowledged_at: null,
  });
  // By id, never by provider and type: that reopened months of alerts.
  assertEquals(patches[0]?.query["id"], "in.(a1,a2)");
  assertEquals(patches[0]?.query["provider_id"], undefined);
  assertEquals(patches[0]?.query["alert_type"], undefined);
});

Deno.test(
  "Undo changes nothing when the closed alerts were never recorded",
  async () => {
    for (const events of [
      [],
      [{ detail: { action: "acknowledge_scraper_alerts_for_entity" } }],
    ]) {
      const { status, body, patches, stored } = await act(
        "reverse_acknowledge_scraper_alerts_for_entity",
        { events },
      );
      assertEquals(status, 409);
      assertStringIncludes(String(body.error), "were not recorded");
      assertEquals(patches, []);
      assertEquals(stored, []);
    }
  },
);

Deno.test("operational alerts follow the same rule", async () => {
  const closed = await act("resolve_operational_alerts_for_entity", {
    source: "operational-alert",
    changed: ["o1"],
  });
  assertEquals((closed.stored[0]?.detail as { ids: string[] }).ids, ["o1"]);
  const undone = await act("reverse_resolve_operational_alerts_for_entity", {
    source: "operational-alert",
    events: [
      {
        detail: {
          action: "resolve_operational_alerts_for_entity",
          ids: ["o1"],
        },
      },
    ],
  });
  assertEquals([undone.status, undone.body.affected], [200, 1]);
  assertEquals(undone.patches[0]?.query["id"], "in.(o1)");
  assertEquals(undone.patches[0]?.body, {
    is_resolved: false,
    resolved_by: null,
    resolved_at: null,
  });
});

Deno.test("an action for the wrong kind of incident is refused", async () => {
  const { status, patches } = await act(
    "reverse_resolve_operational_alerts_for_entity",
  );
  assertEquals(status, 400);
  assertEquals(patches, []);
});

Deno.test(
  "a second run that found nothing does not hide the alerts the first closed",
  async () => {
    const event = (ids?: string[]) => ({
      detail: {
        action: "acknowledge_scraper_alerts_for_entity",
        ...(ids ? { ids } : {}),
      },
    });
    const undo = (events: Array<ReturnType<typeof event>>) =>
      act("reverse_acknowledge_scraper_alerts_for_entity", { events });
    const undone = await undo([event([]), event(["a1", "a2"]), event(["a0"])]);
    assertEquals([undone.status, undone.body.affected], [200, 2]);
    assertEquals(undone.patches[0]?.query["id"], "in.(a1,a2)");
    // Only empty runs: nothing to reopen, and nothing is claimed.
    const nothing = await undo([event([])]);
    assertEquals([nothing.status, nothing.body.affected], [200, 0]);
    // The run before the empty one recorded no rows: say so, never go further back.
    const unknown = await undo([event([]), event(), event(["a0"])]);
    assertEquals([unknown.status, unknown.patches], [409, []]);
  },
);

Deno.test("a change the history did not keep is not called done", async () => {
  const { status, body } = await act("acknowledge_scraper_alerts_for_entity", {
    changed: ["a1"],
    historyDown: true,
  });
  assertEquals(status, 500);
  assertEquals(
    body.error,
    "The action changed 1 alert, but the incident's history did not keep it. Undo will not find them.",
  );
});

Deno.test(
  "a database fault is answered in our words, not its own",
  async () => {
    for (const [action, events] of [
      ["acknowledge_scraper_alerts_for_entity", []],
      [
        "reverse_acknowledge_scraper_alerts_for_entity",
        [{ detail: { ids: ["a1"] } }],
      ],
    ] as const) {
      const { status, body } = await act(action, {
        alertsDown: true,
        events: [...events],
      });
      assertEquals(status, 500);
      assertEquals(
        body.error,
        "The alerts could not be read or changed. Refresh the list, then try again.",
      );
    }
  },
);
