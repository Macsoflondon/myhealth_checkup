import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  SERVICE_KEY,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";

const handler = await captureHandler(() => import("./index.ts"));
const test = (test_name: string, price: number) => ({
  provider_id: "medichecks",
  test_name,
  price,
  url: null,
  collection_method: "home_kit",
  collection_fee_type: "none",
  collection_fee_amount: null,
  clinical_review_type: "included",
  clinical_review_fee: null,
  home_kit_available: true,
  clinic_visit_available: false,
});
const panel = (id: string, sourceTestName: string) => ({
  id,
  slug: `panel-${id}`,
  rows: [
    {
      name: "Medichecks",
      bio: "",
      badge: "",
      variant: "",
      price: "£1",
      providerId: "medichecks",
      sourceTestName,
      method: "at_home",
    },
  ],
});

async function refresh(
  tests: unknown[] | (() => Response),
  refuse: string[] = [],
) {
  const saved: Array<{ id: string; rows: Array<{ price: string }> }> = [];
  let result: { status: number; body: Record<string, unknown> } | undefined;
  await withFakeSupabase(
    {},
    async () => {
      const fake = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        const request = new Request(input, init);
        if (request.method === "PATCH")
          saved.push({
            id: new URL(request.url).searchParams.get("id") ?? "",
            ...((await request.clone().json()) as {
              rows: Array<{ price: string }>;
            }),
          });
        return await fake(input, init);
      };
      const response = await handler(
        new Request("https://test.local/refresh-live-comparison-panels", {
          method: "POST",
          headers: { Authorization: `Bearer ${SERVICE_KEY}` },
        }),
      );
      result = { status: response.status, body: await response.json() };
    },
    {},
    (url, method) => {
      if (url.pathname.endsWith("/provider_tests"))
        return typeof tests === "function" ? tests() : Response.json(tests);
      if (!url.pathname.endsWith("/live_comparison_panels")) return null;
      if (method === "GET")
        return Response.json([panel("a", "Iron"), panel("b", "Thyroid")]);
      return refuse.includes(url.searchParams.get("id") ?? "")
        ? Response.json({ message: "timeout", code: "57014" }, { status: 500 })
        : new Response(null, { status: 204 });
    },
  );
  return { ...result!, saved };
}

Deno.test("each panel is saved with the listed price", async () => {
  const result = await refresh([test("Iron", 39), test("Thyroid", 49.5)]);
  assertEquals([result.status, result.body["success"]], [200, true]);
  assertEquals(
    result.saved.map((row) => row.rows[0]?.price),
    ["£39", "£49.50"],
  );
});

Deno.test(
  "a panel that could not be saved makes the run fail and is named",
  async () => {
    const result = await refresh(
      [test("Iron", 39), test("Thyroid", 49.5)],
      ["eq.b"],
    );
    assertEquals(result.status, 500);
    assertEquals(
      result.body["error"],
      "1 of 2 comparison panels could not be saved: panel-b.",
    );
  },
);

Deno.test("an empty list of tests changes no panel", async () => {
  // Every row would have looked delisted and been removed.
  const result = await refresh([]);
  assertEquals([result.status, result.saved], [500, []]);
});

Deno.test(
  "a failed read is answered in our words and changes nothing",
  async () => {
    const result = await refresh(() =>
      Response.json(
        { message: 'relation "secret_table" does not exist', code: "42P01" },
        { status: 400 },
      ),
    );
    assertEquals(result.status, 500);
    assertEquals(JSON.stringify(result.body).includes("secret_table"), false);
    assertEquals(result.saved, []);
  },
);
