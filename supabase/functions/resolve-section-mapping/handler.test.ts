import { assertEquals } from "jsr:@std/assert@1.0.19";
import type { AdminRefusal } from "../_shared/admin-access.ts";
import type { RpcAnswer } from "../_shared/admin-rpc.ts";
import { createHandler } from "./handler.ts";

function setUp(
  answer: RpcAnswer = {
    data: {
      provider_id: "randox",
      source_section: "iron-anaemia",
      canonical_category: "vitamins",
      tests_moved: 2,
    },
    error: null,
  },
  refusal: AdminRefusal | null = null,
) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const handler = createHandler({
    verify: () => Promise.resolve(refusal),
    rpc: (_auth, name, args) => {
      calls.push({ name, args });
      return Promise.resolve(answer);
    },
  });
  return { calls, handler };
}

const post = (body: unknown) =>
  new Request("http://x/", {
    method: "POST",
    headers: { Authorization: "Bearer admin-token" },
    body: JSON.stringify(body),
  });
const rule = {
  provider_id: "randox",
  source_section: "Iron & Anaemia",
  canonical_category: "vitamins",
};

Deno.test(
  "a rule is saved through the database, which moves its tests",
  async () => {
    const { calls, handler } = setUp();
    const res = await handler(post(rule));
    assertEquals(res.status, 200);
    assertEquals(await res.json(), {
      ok: true,
      provider_id: "randox",
      source_section: "iron-anaemia",
      canonical_category: "vitamins",
      tests_moved: 2,
    });
    assertEquals(calls, [
      {
        name: "admin_set_category_rule",
        args: {
          p_provider_id: "randox",
          p_source_section: "Iron & Anaemia",
          p_category: "vitamins",
        },
      },
    ]);
  },
);

Deno.test(
  "a missing field is refused before the database is asked",
  async () => {
    for (const field of [
      "provider_id",
      "source_section",
      "canonical_category",
    ]) {
      const { calls, handler } = setUp();
      const res = await handler(post({ ...rule, [field]: " " }));
      assertEquals(res.status, 400);
      assertEquals(calls, []);
    }
    const { calls, handler } = setUp();
    assertEquals((await handler(post(null))).status, 400);
    assertEquals(calls, []);
  },
);

Deno.test(
  "a category no page lists comes back as a plain refusal",
  async () => {
    const { handler } = setUp({
      data: null,
      error: {
        code: "22023",
        message: 'No page lists the category "antibody"',
      },
    });
    const res = await handler(
      post({ ...rule, canonical_category: "antibody" }),
    );
    assertEquals(res.status, 400);
    assertEquals(await res.json(), {
      error: 'No page lists the category "antibody".',
    });
  },
);

Deno.test("a caller who is not a two-step admin is refused", async () => {
  const { calls, handler } = setUp(undefined, {
    status: 401,
    error: "Unauthorized",
  });
  assertEquals((await handler(post(rule))).status, 401);
  assertEquals(calls, []);
});
