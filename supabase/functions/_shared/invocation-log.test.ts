import { assert, assertEquals } from "jsr:@std/assert@1.0.19";
import {
  buildInvocationRow,
  outcome,
  safeErrorMessage,
  triggeredBy,
  visitorRowBudget,
  withInvocationLog,
} from "./invocation-log.ts";

const SERVICE = "service-role-key-for-tests";
const jwt = (claims: Record<string, unknown>) =>
  `h.${btoa(JSON.stringify(claims)).replace(/=+$/, "")}.s`;
const req = (headers: Record<string, string> = {}, method = "POST") =>
  new Request("https://fn.test/x?email=a@b.co", { method, headers });

Deno.test("the trigger label comes from the request, never the body", () => {
  assertEquals(
    triggeredBy(
      req({
        "user-agent": "pg_net/0.14.0",
        authorization: `Bearer ${SERVICE}`,
      }),
      SERVICE,
    ),
    "cron",
  );
  assertEquals(
    triggeredBy(req({ "x-mhc-sync-secret": "anything" }), SERVICE),
    "cron",
  );
  assertEquals(
    triggeredBy(req({ authorization: `Bearer ${SERVICE}` }), SERVICE),
    "service",
  );
  assertEquals(
    triggeredBy(
      req({ authorization: `Bearer ${jwt({ role: "service_role" })}` }),
      SERVICE,
    ),
    "service",
  );
  assertEquals(
    triggeredBy(
      req({ authorization: `Bearer ${jwt({ role: "authenticated" })}` }),
      SERVICE,
    ),
    "admin",
  );
  assertEquals(
    triggeredBy(
      req({ authorization: `Bearer ${jwt({ role: "anon" })}` }),
      SERVICE,
    ),
    "public",
  );
  assertEquals(
    triggeredBy(req({ authorization: "Bearer not-a-token" }), SERVICE),
    "public",
  );
  assertEquals(triggeredBy(req(), SERVICE), "public");
});

Deno.test(
  "a 4xx is a failure for scheduled calls and normal for public ones",
  () => {
    assertEquals(outcome(200, "cron"), "success");
    assertEquals(outcome(401, "cron"), "error");
    assertEquals(outcome(401, "service"), "error");
    assertEquals(outcome(401, "public"), "success");
    assertEquals(outcome(403, "admin"), "success");
    assertEquals(outcome(503, "public"), "error");
  },
);

Deno.test("rows carry no body, URL or address, and bounded error text", () => {
  const ok = buildInvocationRow({
    functionName: "f",
    caller: "cron",
    durationMs: 12.6,
    httpStatus: 200,
  });
  assertEquals(ok, {
    function_name: "f",
    status: "success",
    http_status: 200,
    duration_ms: 13,
    error_message: null,
    triggered_by: "cron",
  });
  assertEquals(
    buildInvocationRow({
      functionName: "f",
      caller: "cron",
      durationMs: 1,
      httpStatus: 401,
    }).error_message,
    "It refused the request and gave no reason.",
  );
  const thrown = buildInvocationRow({
    functionName: "f",
    caller: "public",
    durationMs: 1,
    thrown: new Error(
      `lookup failed for jane.doe@example.com ${"x".repeat(900)}`,
    ),
  });
  assertEquals([thrown.status, thrown.http_status], ["error", null]);
  assert(thrown.error_message!.length <= 500);
  assert(thrown.error_message!.includes("[email]"));
  assert(!thrown.error_message!.includes("jane.doe"));
  assertEquals(safeErrorMessage({ secret: 1 }), "Unknown error");
});

Deno.test(
  "the wrapper returns the handler's response and writes one row",
  async () => {
    Deno.env.set("SUPABASE_URL", "https://database.test");
    Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", SERVICE);
    const original = globalThis.fetch;
    const writes: Array<{ url: string; body: Record<string, unknown> }> = [];
    globalThis.fetch = async (input, init) => {
      const request =
        input instanceof Request ? input : new Request(input, init);
      writes.push({ url: request.url, body: await request.json() });
      return new Response(null, { status: 201 });
    };
    try {
      const handler = withInvocationLog(
        "demo",
        () => new Response("secret body", { status: 200 }),
      );
      const response = await handler(req({ "user-agent": "pg_net/0.14.0" }));
      assertEquals(await response.text(), "secret body");
      await new Promise((resolve) => setTimeout(resolve, 0));
      assertEquals(writes.length, 1);
      assertEquals(
        writes[0]?.url,
        "https://database.test/rest/v1/edge_function_logs",
      );
      assertEquals(Object.keys(writes[0]!.body).sort(), [
        "duration_ms",
        "error_message",
        "function_name",
        "http_status",
        "status",
        "triggered_by",
      ]);
      assertEquals(
        [
          writes[0]?.body["function_name"],
          writes[0]?.body["status"],
          writes[0]?.body["triggered_by"],
        ],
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
  },
);

Deno.test("a failing log write never changes the response", async () => {
  Deno.env.set("SUPABASE_URL", "https://database.test");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", SERVICE);
  const original = globalThis.fetch;
  globalThis.fetch = () => Promise.reject(new Error("database down"));
  try {
    const handler = withInvocationLog(
      "demo",
      () => new Response("ok", { status: 200 }),
    );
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
    assertEquals(
      [bodies[0]?.["status"], bodies[0]?.["error_message"]],
      ["error", "Error: boom"],
    );
  } finally {
    globalThis.fetch = original;
  }
});

Deno.test(
  "a failed scheduled call keeps its stated reason, and nothing else from the answer",
  async () => {
    Deno.env.set("SUPABASE_URL", "https://database.test");
    Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", SERVICE);
    const original = globalThis.fetch;
    const rows: Array<Record<string, unknown>> = [];
    globalThis.fetch = async (input, init) => {
      rows.push(await new Request(input as string, init).json());
      return new Response(null, { status: 201 });
    };
    const answer = {
      error: "2 of 764 tests are not mapped. Ask jane.doe@example.com",
      rows: ["private"],
    };
    const run = async (
      headers: Record<string, string>,
      response: () => Response,
    ) => {
      const result = await withInvocationLog("demo", response)(req(headers));
      const text = await result.text();
      await new Promise((resolve) => setTimeout(resolve, 5));
      return { text, message: rows.at(-1)?.["error_message"] };
    };
    const cron = { "user-agent": "pg_net/0.20.3" };
    try {
      const failed = await run(cron, () =>
        Response.json(answer, { status: 500 }),
      );
      assertEquals(
        failed.message,
        "2 of 764 tests are not mapped. Ask [email]",
      );
      assertEquals(
        JSON.parse(failed.text),
        answer,
        "the caller still gets the whole answer",
      );
      assertEquals(JSON.stringify(rows).includes("private"), false);
      // No sentence to keep: not JSON, no error field, or not text.
      assertEquals(
        (await run(cron, () => new Response("boom", { status: 502 }))).message,
        "It had a fault and gave no reason.",
      );
      assertEquals(
        (await run(cron, () => Response.json({ ok: false }, { status: 502 })))
          .message,
        "It had a fault and gave no reason.",
      );
      assertEquals(
        (
          await run(cron, () =>
            Response.json({ error: { code: 1 } }, { status: 502 }),
          )
        ).message,
        "It had a fault and gave no reason.",
      );
      // A visitor's or an admin's answer is never read.
      assertEquals(
        (await run({}, () => Response.json(answer, { status: 500 }))).message,
        "It had a fault and gave no reason.",
      );
    } finally {
      globalThis.fetch = original;
    }
  },
);

Deno.test(
  "a refused call that only claims to be a scheduled run is not a failed run",
  async () => {
    Deno.env.set("SUPABASE_URL", "https://database.test");
    Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", SERVICE);
    const original = globalThis.fetch;
    const rows: Array<Record<string, unknown>> = [];
    globalThis.fetch = async (input, init) => {
      rows.push(await new Request(input as string, init).json());
      return new Response(null, { status: 201 });
    };
    const run = async (headers: Record<string, string>, status: number) => {
      const response = await withInvocationLog("demo", () =>
        Response.json({ error: "Unauthorized" }, { status }),
      )(req(headers));
      assertEquals(response.status, status);
      await new Promise((resolve) => setTimeout(resolve, 5));
      const row = rows.at(-1);
      return [row?.["triggered_by"], row?.["status"], row?.["http_status"]];
    };
    const forged = `Bearer x.${btoa(JSON.stringify({ role: "service_role" }))}.y`;
    try {
      const claims: Record<string, string>[] = [
        { "user-agent": "pg_net/0.20.3" },
        { "x-mhc-sync-secret": "wrong" },
        { "x-cron-secret": "wrong" },
        { authorization: forged },
      ];
      for (const headers of claims)
        for (const status of [401, 403, 405])
          assertEquals(await run(headers, status), [
            "public",
            "success",
            status,
          ]);
      // An accepted scheduled run that fails still counts as one.
      const pgNet = { "user-agent": "pg_net/0.20.3" };
      assertEquals(await run(pgNet, 500), ["cron", "error", 500]);
      assertEquals(await run(pgNet, 409), ["cron", "error", 409]);
      // Our own key being refused is our fault, not a stranger's call.
      assertEquals(await run({ authorization: `Bearer ${SERVICE}` }, 401), [
        "service",
        "error",
        401,
      ]);
    } finally {
      globalThis.fetch = original;
    }
  },
);

Deno.test("a function with no schedule never logs a scheduled run", () => {
  const member = {
    authorization: `Bearer ${jwt({ role: "authenticated" })}`,
  };
  const claims: Record<string, string>[] = [
    { "user-agent": "pg_net/0.20.3" },
    { "x-mhc-sync-secret": "anything" },
    { "x-cron-secret": "anything" },
    { authorization: `Bearer ${jwt({ role: "service_role" })}` },
  ];
  for (const audience of ["visitors", "admins"] as const) {
    for (const headers of claims)
      assertEquals(triggeredBy(req(headers), SERVICE, audience), "public");
    assertEquals(
      triggeredBy(
        req({ authorization: `Bearer ${SERVICE}` }),
        SERVICE,
        audience,
      ),
      "service",
    );
    assertEquals(triggeredBy(req(), "", audience), "public");
  }
  // A member of the site is not an admin.
  assertEquals(triggeredBy(req(member), SERVICE, "visitors"), "public");
  assertEquals(triggeredBy(req(member), SERVICE, "admins"), "admin");
});

Deno.test("a flood of visitors fills one minute's budget, not the log", () => {
  let now = 0;
  const mayWrite = visitorRowBudget(3, () => now);
  const wave = () => Array.from({ length: 5 }, () => mayWrite("public"));
  assertEquals(wave(), [true, true, true, false, false]);
  // The runs the health check judges are always written.
  assertEquals(
    [mayWrite("cron"), mayWrite("service"), mayWrite("admin")],
    [true, true, true],
  );
  now = 60_000;
  assertEquals(wave(), [true, true, true, false, false]);
});
