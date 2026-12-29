import { assertEquals } from "jsr:@std/assert@1.0.19";
import { RunOutcome } from "./run-outcome.ts";

function status(act: (outcome: RunOutcome) => void): string {
  const outcome = new RunOutcome();
  act(outcome);
  return outcome.status;
}

Deno.test(
  "a run is a success only when everything it asked for was answered",
  () => {
    assertEquals(
      status((o) => o.read()),
      "success",
    );
    // 404 is an answer, or a removed test would block delisting for good.
    assertEquals(
      status((o) => (o.read(), o.gone())),
      "success",
    );
    assertEquals(
      status((o) => o.gone()),
      "success",
    );
    assertEquals(
      status((o) => (o.read(), o.unread({ message: "HTTP 503" }))),
      "partial",
    );
    assertEquals(
      status((o) => (o.read(), o.problem({ message: "write" }))),
      "partial",
    );
    assertEquals(
      status((o) => o.unread({ message: "HTTP 503" })),
      "error",
    );
    assertEquals(
      status((o) => (o.read(), o.noSource("feed"))),
      "error",
    );
  },
);

Deno.test("at most 50 problems are stored and the count stays exact", () => {
  const outcome = new RunOutcome();
  outcome.read();
  for (let i = 0; i < 70; i++)
    outcome.unread({ message: "x".repeat(500), test: `${i}` });
  assertEquals(outcome.errors.length, 50);
  assertEquals(outcome.errors[0]?.message.length, 300);
  assertEquals(outcome.metadata(), {
    pages_read: 1,
    pages_gone: 0,
    pages_unread: 70,
    problem_count: 70,
  });
});
