import { pricesInDoubt } from "./listing-rules.ts";
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { runAnswer, RunOutcome } from "./run-outcome.ts";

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

Deno.test(
  "a few pages gone are removed tests; more than a quarter, or all, are not",
  () => {
    const run = (read: number, gone: number) => {
      const outcome = new RunOutcome();
      for (let i = 0; i < read; i++) outcome.read();
      for (let i = 0; i < gone; i++) outcome.gone();
      return outcome;
    };
    for (const [read, gone] of [
      [1, 1],
      [2, 3],
      [12, 4],
      [90, 9],
    ] as const)
      assertEquals(run(read, gone).status, "success", `${gone} gone`);
    for (const [read, gone] of [
      [11, 4],
      [20, 14],
    ] as const)
      assertEquals(run(read, gone).status, "partial", `${gone} gone`);
    // London Medical Laboratory with every address dead used to be a success.
    for (const gone of [1, 34])
      assertEquals(run(0, gone).status, "error", `all ${gone} gone`);
    const moved = run(20, 14);
    assertEquals(moved.errors, [
      {
        message:
          "14 of 34 pages no longer exist, so the provider may have changed its addresses",
      },
    ]);
    assertEquals(moved.metadata().problem_count, 1);
    assertEquals(run(12, 4).errors, []);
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

Deno.test(
  "a failed run answers 502 with one sentence; any other run answers 200",
  () => {
    assertEquals(
      runAnswer("error", [
        { message: "the page answered HTTP 429", url: "https://shop.test/a" },
        { message: "second" },
        { message: "third" },
      ]),
      {
        httpStatus: 502,
        error:
          "The run failed: the page answered HTTP 429 (https://shop.test/a), and 2 more.",
      },
    );
    assertEquals(runAnswer("error", [{ message: "the feed gave no answer" }]), {
      httpStatus: 502,
      error: "The run failed: the feed gave no answer.",
    });
    assertEquals(runAnswer("error", []), {
      httpStatus: 502,
      error: "The run failed and gave no reason.",
    });
    assertEquals(runAnswer("partial", [{ message: "one page" }]), {
      httpStatus: 200,
    });
    assertEquals(runAnswer("success", []), { httpStatus: 200 });
  },
);

Deno.test(
  "a few tests without a price are not for sale; many are a page we misread",
  () => {
    const run = (read: number, unpriced: number) => {
      const outcome = new RunOutcome();
      for (let i = 0; i < read; i++) outcome.read();
      for (let i = 0; i < unpriced; i++) outcome.unpriced();
      return outcome;
    };
    // Or a test the provider no longer sells would keep every other delisting
    // waiting for good.
    assertEquals(run(30, 3).status, "success");
    assertEquals(run(30, 3).metadata().pages_without_price, 3);
    assertEquals(run(9, 4).status, "partial");
    assertEquals(run(9, 4).errors, [
      {
        message:
          "4 of 13 tests show no price, so the provider may have changed its pages",
      },
    ]);
    assertEquals(run(0, 1).status, "error");
    assertEquals("pages_without_price" in run(1, 0).metadata(), false);
  },
);

Deno.test("a held run says so first, in the words its readers look for", () => {
  // private.sync_problem() and runProblem() (Crux Control) search for these
  // words. A change here is a change there.
  const WORDS = "no price was written";
  const shop = [39, 59, 99, 149];
  for (const doubt of [
    pricesInDoubt(shop.map((held) => ({ held, next: held * 100 }))),
    pricesInDoubt(shop.map((held) => ({ held, next: 60 }))),
  ]) {
    assertEquals(doubt?.includes(WORDS), true, String(doubt));
    const outcome = new RunOutcome();
    outcome.read();
    // More failed pages than a run's log holds, as Lola Health can have.
    for (let i = 0; i < 60; i++) outcome.unread({ message: `page ${i}` });
    outcome.problem({ message: doubt ?? "" });
    assertEquals(outcome.errors.length, 50);
    assertEquals(outcome.errors[0]?.message, doubt);
    assertEquals(outcome.metadata().problem_count, 61);
    assertEquals(outcome.status, "partial");
  }
});
