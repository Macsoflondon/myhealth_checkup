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
    /** Ids the database says it changed. */
    changed?: string[];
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
          entity: "randox:broken_url",
        });
      if (table === "soc_incident_events" && method === "GET") {
        eventFilters.push(url.searchParams.get("detail->>action") ?? "");
        return Response.json(options.events ?? []);
      }
      if (table === "soc_incident_events" && method === "POST") {
        stored.push(JSON.parse(bodyText));
        return new Response(null, { status: 201 });
      }
      if (
        (table === "scraper_alerts" || table === "operational_alerts") &&
        method === "PATCH"
      ) {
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
        body: JSON.stringify({ incident_id: INCIDENT, action }),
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
  assertEquals(patches[0]?.body, { acknowledged: false });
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
  assertEquals(undone.patches[0]?.body, { is_resolved: false });
});

Deno.test("an action for the wrong kind of incident is refused", async () => {
  const { status, patches } = await act(
    "reverse_resolve_operational_alerts_for_entity",
  );
  assertEquals(status, 400);
  assertEquals(patches, []);
});
