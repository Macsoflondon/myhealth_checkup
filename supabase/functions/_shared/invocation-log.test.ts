import { assert, assertEquals } from "jsr:@std/assert@1.0.19";
import {
  buildInvocationRow,
  outcome,
  safeErrorMessage,
  triggeredBy,
  withInvocationLog,
} from "./invocation-log.ts";

const SERVICE = "service-role-key-for-tests";
const jwt = (claims: Record<string, unknown>) =>
  `h.${btoa(JSON.stringify(claims)).replace(/=+$/, "")}.s`;
const req = (headers: Record<string, string> = {}, method = "POST") =>
  new Request("https://fn.test/x?email=a@b.co", { method, headers });

Deno.test("the trigger label comes from the request, never the body", () => {
  assertEquals(triggeredBy(req({ "user-agent": "pg_net/0.14.0", authorization: `Bearer ${SERVICE}` }), SERVICE), "cron");
  assertEquals(triggeredBy(req({ "x-mhc-sync-secret": "anything" }), SERVICE), "cron");
  assertEquals(triggeredBy(req({ authorization: `Bearer ${SERVICE}` }), SERVICE), "service");
  assertEquals(triggeredBy(req({ authorization: `Bearer ${jwt({ role: "service_role" })}` }), SERVICE), "service");
  assertEquals(triggeredBy(req({ authorization: `Bearer ${jwt({ role: "authenticated" })}` }), SERVICE), "admin");
  assertEquals(triggeredBy(req({ authorization: `Bearer ${jwt({ role: "anon" })}` }), SERVICE), "public");
  assertEquals(triggeredBy(req({ authorization: "Bearer not-a-token" }), SERVICE), "public");
  assertEquals(triggeredBy(req(), SERVICE), "public");
});

Deno.test("a 4xx is a failure for scheduled calls and normal for public ones", () => {
  assertEquals(outcome(200, "cron"), "success");
  assertEquals(outcome(401, "cron"), "error");
  assertEquals(outcome(401, "service"), "error");
  assertEquals(outcome(401, "public"), "success");
  assertEquals(outcome(403, "admin"), "success");
  assertEquals(outcome(503, "public"), "error");
});

Deno.test("rows carry no body, URL or address, and bounded error text", () => {
  const ok = buildInvocationRow({ functionName: "f", caller: "cron", durationMs: 12.6, httpStatus: 200 });
  assertEquals(ok, {
    function_name: "f",
    status: "success",
    http_status: 200,
    duration_ms: 13,
    error_message: null,
    triggered_by: "cron",
  });
  assertEquals(
    buildInvocationRow({ functionName: "f", caller: "cron", durationMs: 1, httpStatus: 401 }).error_message,
    "HTTP 401",
  );
  const thrown = buildInvocationRow({
    functionName: "f",
    caller: "public",
    durationMs: 1,
    thrown: new Error(`lookup failed for jane.doe@example.com ${"x".repeat(900)}`),
  });
  assertEquals([thrown.status, thrown.http_status], ["error", null]);
  assert(thrown.error_message!.length <= 500);
  assert(thrown.error_message!.includes("[email]"));
  assert(!thrown.error_message!.includes("jane.doe"));
  assertEquals(safeErrorMessage({ secret: 1 }), "Unknown error");
});

Deno.test("the wrapper returns the handler's response and writes one row", async () => {
  Deno.env.set("SUPABASE_URL", "https://database.test");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", SERVICE);
  const original = globalThis.fetch;
  const writes: Array<{ url: string; body: Record<string, unknown> }> = [];
  globalThis.fetch = async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    writes.push({ url: request.url, body: await request.json() });
    return new Response(null, { status: 201 });
  };
  try {
    const handler = withInvocationLog("demo", () => new Response("secret body", { status: 200 }));
    const response = await handler(req({ "user-agent": "pg_net/0.14.0" }));
    assertEquals(await response.text(), "secret body");
    await new Promise((resolve) => setTimeout(resolve, 0));
    assertEquals(writes.length, 1);
    assertEquals(writes[0]?.url, "https://database.test/rest/v1/edge_function_logs");
    assertEquals(Object.keys(writes[0]!.body).sort(), [
      "duration_ms",
      "error_message",
      "function_name",
      "http_status",
      "status",
      "triggered_by",
    ]);
    assertEquals(
      [writes[0]?.body["function_name"], writes[0]?.body["status"], writes[0]?.body["triggered_by"]],
      ["demo", "success", "cron"],
    );
    assert(!JSON.stringify(writes).includes("secret body"));
    assert(!JSON.stringify(writes).includes("a@b.co"));
    // Preflights are not logged.
    await handler(req({}, "OPTIONS"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assertEquals(writes.length, 1);
  } finally {
    globalThis.fetch = original;
  }
});

Deno.test("a failing log write never changes the response", async () => {
  Deno.env.set("SUPABASE_URL", "https://database.test");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", SERVICE);
  const original = globalThis.fetch;
  globalThis.fetch = () => Promise.reject(new Error("database down"));
  try {
    const handler = withInvocationLog("demo", () => new Response("ok", { status: 200 }));
    assertEquals((await handler(req())).status, 200);
    await new Promise((resolve) => setTimeout(resolve, 0));
  } finally {
    globalThis.fetch = original;
  }
});

Deno.test("a thrown error is logged and still thrown", async () => {
  const original = globalThis.fetch;
  const bodies: Array<Record<string, unknown>> = [];
  globalThis.fetch = async (input, init) => {
    bodies.push(await new Request(input as string, init).json());
    return new Response(null, { status: 201 });
  };
  try {
    const handler = withInvocationLog("demo", () => {
      throw new Error("boom");
    });
    let caught = "";
    try {
      await handler(req());
    } catch (e) {
      caught = (e as Error).message;
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    assertEquals(caught, "boom");
    assertEquals([bodies[0]?.["status"], bodies[0]?.["error_message"]], ["error", "Error: boom"]);
  } finally {
    globalThis.fetch = original;
  }
});
