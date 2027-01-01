import { assertEquals } from "jsr:@std/assert@1.0.19";
import { HeldPrices } from "./held-prices.ts";

/** A queue, what it wrote, what it left and what it said. */
function queue() {
  const prices = new HeldPrices();
  const wrote: number[] = [];
  const left: number[] = [];
  const said: unknown[] = [];
  return {
    prices,
    wrote,
    left,
    said,
    take: (held: unknown, next: number) =>
      prices.take(held, next, {
        write: () => Promise.resolve(void wrote.push(next)),
        leave: () => void left.push(next),
      }),
    settle: () => prices.settle({ problem: (what) => void said.push(what) }),
  };
}

Deno.test("the first prices of a run wait until there are enough", async () => {
  const q = queue();
  q.take(10, 11);
  q.take(10, 12);
  await q.prices.release(3);
  assertEquals(q.wrote, []);
  q.take(10, 13);
  await q.prices.release(3);
  assertEquals(q.wrote, [11, 12, 13]);
  // What was written is not written again.
  assertEquals(await q.settle(), true);
  assertEquals([q.wrote, q.left, q.said], [[11, 12, 13], [], []]);
  assertEquals(q.prices.read, 3);
});

Deno.test("a run in doubt writes nothing more and says why once", async () => {
  const q = queue();
  q.take(10, 1000);
  q.take(10, 1100);
  await q.prices.release(1);
  assertEquals(await q.settle(), false);
  assertEquals([q.wrote, q.left], [[], [1000, 1100]]);
  assertEquals(q.said, [{ message: q.prices.doubt }]);
});
