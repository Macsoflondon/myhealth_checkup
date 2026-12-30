// What the kit picture job answers. A scheduled job is judged by its answer,
// so a run that left a test without a picture must not answer 200.
// Needs no network.
import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";

const handler = await captureHandler(() => import("./index.ts"));

interface Row {
  id: string;
  test_name: string;
  url: string;
  image_url: string | null;
}

async function run(rows: Row[], picture: () => Response) {
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  const previous = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"].map(
    (name) => [name, Deno.env.get(name)] as const,
  );
  Deno.env.set("SUPABASE_URL", "https://database.test");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-only-key");
  console.error = () => {};
  const updates: string[] = [];
  globalThis.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method =
      init?.method ?? (input instanceof Request ? input.method : "GET");
    const answer = (): Response => {
      if (url.pathname.endsWith("/rpc/mhc_sync_secret"))
        return Response.json("test-sync-secret");
      if (url.hostname !== "database.test") return picture();
      if (url.pathname.endsWith("/edge_function_logs"))
        return new Response(null, { status: 201 });
      if (url.pathname.includes("/storage/v1/object/"))
        return Response.json({ Key: "stored" });
      if (url.pathname.endsWith("/provider_tests")) {
        if (method === "PATCH") {
          const ids = (url.searchParams.get("id") ?? "")
            .replace(/^in\.\(|\)$/g, "")
            .split(",")
            .map((id) => id.replaceAll('"', ""));
          updates.push(...ids);
          return Response.json(ids.map((id) => ({ id })));
        }
        return Response.json(rows);
      }
      return Response.json([]);
    };
    return Promise.resolve(answer());
  };
  try {
    const response = await handler(
      new Request("https://test.local/randox-kit-images", {
        method: "POST",
        headers: { "x-mhc-sync-secret": "test-sync-secret" },
      }),
    );
    return {
      status: response.status,
      body: (await response.json()) as Record<string, unknown>,
      updates,
    };
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalError;
    for (const [name, value] of previous)
      if (value === undefined) Deno.env.delete(name);
      else Deno.env.set(name, value);
  }
}

const mapped: Row = {
  id: "a",
  test_name: "Gut Microbiome",
  url: "https://randoxhealth.com/en-GB/product/home/gut-microbiome-test",
  image_url: null,
};
const unmapped: Row = {
  id: "b",
  test_name: "A product added yesterday",
  url: "https://randoxhealth.com/en-GB/product/home/brand-new-test",
  image_url: null,
};
const webp = () =>
  new Response(new Uint8Array([1, 2, 3]), {
    headers: { "content-type": "image/webp" },
  });

Deno.test("every test has its kit picture: 200", async () => {
  const { status, body, updates } = await run([mapped], webp);
  assertEquals(status, 200);
  assertEquals(body.ok, true);
  assertEquals(body.error, undefined);
  assertEquals(updates, ["a"]);
});

Deno.test(
  "a test with no kit picture mapped is an error, not a 200",
  async () => {
    const { status, body, updates } = await run([mapped, unmapped], webp);
    assertEquals(status, 502);
    assertEquals(body.ok, false);
    assertStringIncludes(
      String(body.error),
      "1 active Randox test has no kit picture mapped",
    );
    // The tests that do have a picture still get it.
    assertEquals(updates, ["a"]);
  },
);

Deno.test(
  "a picture that cannot be fetched is an error, not a 200",
  async () => {
    const { status, body, updates } = await run(
      [mapped],
      () => new Response("gone", { status: 404 }),
    );
    assertEquals(status, 502);
    assertStringIncludes(
      String(body.error),
      "1 kit picture could not be stored on every test",
    );
    assertEquals(updates, []);
  },
);

Deno.test("a call without the secret is refused", async () => {
  const originalFetch = globalThis.fetch;
  Deno.env.set("SUPABASE_URL", "https://database.test");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-only-key");
  globalThis.fetch = (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    return Promise.resolve(
      url.pathname.endsWith("/rpc/mhc_sync_secret")
        ? Response.json("test-sync-secret")
        : new Response(null, { status: 201 }),
    );
  };
  try {
    const response = await handler(
      new Request("https://test.local/randox-kit-images", { method: "POST" }),
    );
    assertEquals(response.status, 401);
    await response.body?.cancel();
  } finally {
    globalThis.fetch = originalFetch;
  }
});
