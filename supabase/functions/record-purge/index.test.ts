import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  SERVICE_KEY,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";

const handler = await captureHandler(() => import("./index.ts"));
const due = (queue_id: number, storage_bucket = "test-results") => ({
  queue_id,
  storage_bucket,
  storage_path: `user/${queue_id}.pdf`,
});

async function purge(options: {
  queue?: unknown[];
  removal?: (path: string) => Response;
}) {
  const completed: Array<Record<string, unknown>> = [];
  let result: { status: number; body: Record<string, unknown> } | undefined;
  await withFakeSupabase(
    {},
    async () => {
      const fake = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        const request = new Request(input, init);
        if (request.url.endsWith("/rpc/record_purge_complete"))
          completed.push(
            (await request.clone().json()) as Record<string, unknown>,
          );
        return await fake(input, init);
      };
      const response = await handler(
        new Request("https://test.local/record-purge", {
          method: "POST",
          headers: { Authorization: `Bearer ${SERVICE_KEY}` },
        }),
      );
      result = { status: response.status, body: await response.json() };
    },
    {},
    (url) => {
      if (url.pathname.endsWith("/rpc/record_purge_due"))
        return Response.json(options.queue ?? []);
      if (url.pathname.endsWith("/rpc/record_purge_complete"))
        return Response.json(null);
      if (url.pathname.includes("/storage/v1/object/"))
        return options.removal?.(url.pathname) ?? Response.json([]);
      return null;
    },
  );
  return { ...result!, completed };
}

Deno.test("an empty queue and a full deletion are a success", async () => {
  assertEquals((await purge({})).status, 200);
  const done = await purge({ queue: [due(1), due(2)] });
  assertEquals([done.status, done.body], [200, { removed: 2, failed: 0 }]);
});

Deno.test(
  "a health file that could not be deleted makes the run fail",
  async () => {
    // It used to answer 200 with failed: 1, which nothing read.
    const result = await purge({
      queue: [due(1, "another-bucket"), due(2)],
    });
    assertEquals(result.status, 500);
    assertEquals(result.body, {
      error:
        "1 of 2 files due for deletion could not be deleted. They are tried again every hour.",
      removed: 1,
      failed: 1,
    });
    assertEquals(
      result.completed.map((row) => [row["p_queue_id"], row["p_error"]]),
      [
        [1, "bucket not allowed: another-bucket"],
        [2, null],
      ],
    );
    const refused = await purge({
      queue: [due(3)],
      removal: () =>
        Response.json({ message: "storage is down" }, { status: 503 }),
    });
    assertEquals([refused.status, refused.body["failed"]], [500, 1]);
  },
);
