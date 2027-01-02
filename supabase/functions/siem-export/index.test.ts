// The export against a fake database and webhook: what leaves, in what order,
// and what it answers when it could not do its work.
import { assertEquals, assertMatch } from "jsr:@std/assert@1.0.19";
import { hmacHex } from "../_shared/rate-limit.ts";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  SERVICE_KEY,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";

const handler = await captureHandler(() => import("./index.ts"));
const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
type Row = { id: string; created_at: string };
const SHARED = "2026-12-01T10:00:00.123456+00:00";

/** What the database does with the filter: rows after a time and an id. */
function after(rows: Row[], filter: string): Row[] {
  const [, at = "", , id = ""] =
    /gt\."([^"]+)",and\((\w+)\.eq\."[^"]+",id\.gt\.([0-9a-f-]+)\)/.exec(
      filter,
    ) ?? [];
  return rows
    .filter(
      (row) => row.created_at > at || (row.created_at === at && row.id > id),
    )
    .sort(
      (a, b) =>
        a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
    )
    .slice(0, 500);
}

async function run(
  options: {
    edgeRows?: Row[];
    webhook?: () => Response;
    env?: Record<string, string | null>;
    cursorSaveFails?: boolean;
    token?: string;
  } = {},
) {
  const sent: Array<{ source: string; ids: string[]; signed: boolean }> = [];
  const reads: Record<string, URL> = {};
  const saved: Array<Record<string, unknown>> = [];
  let cursor = {
    last_exported_at: "1970-01-01T00:00:00Z",
    last_exported_id: null as string | null,
  };
  let result: { status: number; body: Record<string, unknown> } | undefined;
  await withFakeSupabase(
    {},
    async () => {
      const inner = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        const url = new URL(
          input instanceof Request ? input.url : String(input),
        );
        const table = url.pathname.split("/").at(-1) ?? "";
        const method = init?.method ?? "GET";
        if (url.hostname === "siem.example") {
          const text = String(init?.body);
          const batch = JSON.parse(text);
          const headers = new Headers(init?.headers);
          sent.push({
            source: batch.source,
            ids: batch.records.map((row: Row) => row.id),
            signed:
              headers.get("X-MHC-Signature") ===
              (await hmacHex("sign-with-this", text)),
          });
          return options.webhook?.() ?? new Response(null, { status: 202 });
        }
        if (table === "siem_export_cursor" && method === "PATCH") {
          const body = JSON.parse(String(init?.body));
          if (options.cursorSaveFails)
            return Response.json({ message: "down" }, { status: 500 });
          saved.push({ ...body, source: url.searchParams.get("source") });
          if (
            url.searchParams.get("source") === "eq.edge_function_logs" &&
            body.last_exported_at
          )
            cursor = body;
          return new Response(null, { status: 204 });
        }
        if (table === "siem_export_cursor")
          return Response.json([
            url.searchParams.get("source") === "eq.edge_function_logs"
              ? cursor
              : { last_exported_at: null, last_exported_id: null },
          ]);
        if (method === "GET" && url.searchParams.has("or")) {
          reads[table] = url;
          return Response.json(
            table === "edge_function_logs"
              ? after(options.edgeRows ?? [], url.searchParams.get("or") ?? "")
              : [],
          );
        }
        return await inner(input, init);
      };
      const response = await handler(
        new Request("https://test.local/siem-export", {
          method: "POST",
          headers: { Authorization: `Bearer ${options.token ?? SERVICE_KEY}` },
        }),
      );
      result = { status: response.status, body: await response.json() };
      globalThis.fetch = inner;
    },
    options.env ?? {
      SIEM_WEBHOOK_URL: "https://siem.example/in",
      SIEM_HMAC_SECRET: "sign-with-this",
    },
  );
  return { ...result!, sent, reads, saved };
}

Deno.test(
  "rows that share a time are each sent once, across batches",
  async () => {
    // 1,200 rows with one time: by time alone, all after the first 500 were lost.
    const edgeRows = Array.from({ length: 1200 }, (_, n) => ({
      id: uuid(n),
      created_at: SHARED,
    }));
    const result = await run({ edgeRows });
    assertEquals(result.status, 200);
    assertEquals(
      result.sent.map((batch) => [
        batch.source,
        batch.ids.length,
        batch.signed,
      ]),
      [
        ["edge_function_logs", 500, true],
        ["edge_function_logs", 500, true],
        ["edge_function_logs", 200, true],
      ],
    );
    assertEquals(
      result.sent.flatMap((batch) => batch.ids),
      edgeRows.map((row) => row.id),
    );
  },
);

Deno.test("copies of records and addresses are never asked for", async () => {
  const { reads } = await run();
  assertEquals(Object.keys(reads).sort(), [
    "audit_logs",
    "csp_reports",
    "edge_function_logs",
    "role_audit_log",
  ]);
  for (const url of Object.values(reads)) {
    const columns = (url.searchParams.get("select") ?? "").split(",");
    for (const kept of [
      "*",
      "old_data",
      "new_data",
      "ip_address",
      "user_agent",
      "metadata",
      "report",
    ])
      assertEquals(columns.includes(kept), false, kept);
    // Rows a slow transaction may still add to are left for the next run.
    const time = url.searchParams.has("received_at")
      ? "received_at"
      : "created_at";
    assertMatch(url.searchParams.get(time) ?? "", /^lt\./);
  }
});

Deno.test(
  "a refused batch is an error, and its rows are sent again",
  async () => {
    const edgeRows = [{ id: uuid(1), created_at: SHARED }];
    const result = await run({
      edgeRows,
      webhook: () => new Response("their words", { status: 500 }),
    });
    assertEquals(result.status, 502);
    assertEquals(
      result.body["error"],
      "Not exported: edge_function_logs (the webhook answered HTTP 500).",
    );
    assertEquals(JSON.stringify(result.body).includes("their words"), false);
    // The cursor did not move, and the reason is on record.
    const edge = result.saved.filter(
      (row) => row["source"] === "eq.edge_function_logs",
    );
    assertEquals(edge.length, 1);
    assertEquals(edge[0]?.["last_error"], "the webhook answered HTTP 500");
    assertEquals("last_exported_at" in edge[0]!, false);
  },
);

Deno.test("a cursor that cannot be saved is an error", async () => {
  const result = await run({ cursorSaveFails: true });
  assertEquals(result.status, 502);
  assertMatch(String(result.body["error"]), /cursor could not be saved/);
});

Deno.test(
  "with no webhook or no signing secret nothing is read or sent",
  async () => {
    for (const env of [
      { SIEM_WEBHOOK_URL: null, SIEM_HMAC_SECRET: "s" },
      { SIEM_WEBHOOK_URL: "https://siem.example/in", SIEM_HMAC_SECRET: null },
      { SIEM_WEBHOOK_URL: "http://siem.example/in", SIEM_HMAC_SECRET: "s" },
    ]) {
      const result = await run({ env });
      assertEquals([result.status, result.sent, result.reads], [503, [], {}]);
      assertMatch(String(result.body["error"]), /switched off/);
    }
  },
);
