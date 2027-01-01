import { assertEquals } from "jsr:@std/assert@1.0.19";
import { withAdminCors } from "../_shared/admin-cors.ts";
import type { AdminRefusal } from "../_shared/admin-access.ts";
import type { AdminRpcDeps, RpcAnswer } from "../_shared/admin-rpc.ts";
import { createHandler, readChanges } from "./handler.ts";

interface Call {
  auth: string;
  name: string;
  args: Record<string, unknown>;
}

function setUp(
  answer: RpcAnswer = { data: { tests: [] }, error: null },
  refusal: AdminRefusal | null = null,
) {
  const calls: Call[] = [];
  const deps: AdminRpcDeps = {
    verify: () => Promise.resolve(refusal),
    rpc: (auth, name, args) => {
      calls.push({ auth, name, args });
      return Promise.resolve(answer);
    },
  };
  return { calls, handler: createHandler(deps) };
}

const post = (body: unknown) =>
  new Request("http://x/", {
    method: "POST",
    headers: { Authorization: "Bearer admin-token" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const change = {
  id: "00000000-0000-4000-8000-000000000001",
  from: "gut",
  to: "liver",
};

Deno.test("the calls the old button made only preview now", async () => {
  for (const body of ["", {}, { dryRun: false }, { dryRun: true }]) {
    const { calls, handler } = setUp();
    const res = await handler(post(body));
    assertEquals(res.status, 200);
    assertEquals(await res.json(), { tests: [] });
    assertEquals(calls, [
      {
        auth: "Bearer admin-token",
        name: "admin_category_review",
        args: { p_search: null },
      },
    ]);
  }
});

Deno.test("a search is passed on, at most 100 characters of it", async () => {
  const { calls, handler } = setUp();
  await handler(post({ action: "preview", search: "x".repeat(300) }));
  assertEquals(calls[0].args, { p_search: "x".repeat(100) });
});

Deno.test("only ticked and confirmed tests are changed", async () => {
  const { calls, handler } = setUp({
    data: { confirmed: 1, refused: 0, results: [] },
    error: null,
  });
  const res = await handler(
    post({
      action: "apply",
      confirm: true,
      changes: [{ ...change, extra: 1 }],
    }),
  );
  assertEquals(res.status, 200);
  assertEquals(calls, [
    {
      auth: "Bearer admin-token",
      name: "admin_confirm_test_categories",
      args: { p_changes: [change] },
    },
  ]);
});

Deno.test(
  "nothing reaches the database without a confirmation and a valid list",
  async () => {
    for (const body of [
      { action: "apply", changes: [change] },
      { action: "apply", confirm: "true", changes: [change] },
      { action: "apply", confirm: true },
      { action: "apply", confirm: true, changes: [] },
      { action: "apply", confirm: true, changes: [{ id: change.id }] },
      { action: "apply", confirm: true, changes: Array(201).fill(change) },
      { action: "run" },
      [change],
      "{not json",
    ]) {
      const { calls, handler } = setUp();
      const res = await handler(post(body));
      assertEquals(res.status, 400);
      assertEquals(typeof (await res.json()).error, "string");
      assertEquals(calls, []);
    }
  },
);

Deno.test(
  "a caller who is not a two-step admin is refused before anything is read",
  async () => {
    const { calls, handler } = setUp(undefined, {
      status: 403,
      error: "Two-step sign-in required",
    });
    const res = await handler(post({}));
    assertEquals(res.status, 403);
    assertEquals(await res.json(), { error: "Two-step sign-in required" });
    assertEquals(calls, []);
  },
);

Deno.test(
  "database answers become plain ones, and internals stay out",
  async () => {
    const cases: [string, number, string][] = [
      ["22023", 400, "Choose between 1 and 200 tests."],
      ["22P02", 400, "A test id in the request is not valid."],
      ["42501", 403, "Admin role required."],
    ];
    for (const [code, status, error] of cases) {
      const { handler } = setUp({
        data: null,
        error: { code, message: error.replace(/\.$/, "") },
      });
      const res = await handler(post({}));
      assertEquals(res.status, status);
      assertEquals(await res.json(), { error });
    }
    const { handler } = setUp({
      data: null,
      error: { code: "XX000", message: "relation secret_table is broken" },
    });
    const res = await handler(post({}));
    assertEquals(res.status, 500);
    assertEquals((await res.text()).includes("secret_table"), false);
  },
);

Deno.test("a preflight needs no sign-in and a GET is refused", async () => {
  const { calls, handler: inner } = setUp();
  // As index.ts serves it: the wrapper answers the preflight.
  const handler = withAdminCors(inner);
  assertEquals(
    (await handler(new Request("http://x/", { method: "OPTIONS" }))).status,
    200,
  );
  assertEquals((await handler(new Request("http://x/"))).status, 405);
  assertEquals(calls, []);
});

Deno.test("a test with no page yet can be confirmed", () => {
  assertEquals(readChanges([{ ...change, from: null }]), [
    { ...change, from: null },
  ]);
});

Deno.test(
  "the database's own refusal never names a table, function or role",
  async () => {
    for (const [code, message] of [
      ["42501", "permission denied for function secret_name"],
      ["42501", "must be owner of table secret_name"],
      ["42501", 'permission denied to set role "secret_name"'],
      ["22023", 'role "secret_name" does not exist'],
      ["22023", "cannot extract elements from a scalar"],
    ]) {
      const { handler } = setUp({ data: null, error: { code, message } });
      const res = await handler(post({}));
      assertEquals(res.status, 500, message);
      const shown = await res.text();
      assertEquals(/secret_name|scalar/.test(shown), false, shown);
    }
  },
);
