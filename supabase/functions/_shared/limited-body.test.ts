import { assertEquals, assertRejects } from "jsr:@std/assert@1.0.19";
import { limitedBytes, limitedText } from "./limited-body.ts";

Deno.test("a body within the limit is read whole", async () => {
  // Three bytes for each pound sign and dash, split across two chunks.
  const text = "£49 – 5 days";
  const bytes = new TextEncoder().encode(text);
  const chunked = new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(bytes.slice(0, 1));
        controller.enqueue(bytes.slice(1));
        controller.close();
      },
    }),
  );
  assertEquals(await limitedText(chunked, bytes.length), text);
  assertEquals(await limitedText(new Response("")), "");
  assertEquals((await limitedBytes(new Response(null), 5))?.length, 0);
});

Deno.test("a longer body is refused, stated or not", async () => {
  assertEquals(await limitedBytes(new Response("123456"), 5), null);
  const lying = new Response("123456", { headers: { "content-length": "2" } });
  assertEquals(await limitedBytes(lying, 5), null);
  const stated = new Response("1", { headers: { "content-length": "9" } });
  assertEquals(await limitedBytes(stated, 5), null);
  await assertRejects(() => limitedText(new Response("123456"), 5), Error);
});
