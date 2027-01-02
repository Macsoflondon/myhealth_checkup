import { strict as assert } from "node:assert";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  catalogueRow,
  claudeReply,
  post,
  settle,
  withFakeSite,
  type FakeSite,
  type Recorded,
} from "../_shared/testing/fake-ai-site.ts";

const handler = await captureHandler(() => import("./index.ts"));

const catalogue = [
  catalogueRow("alpha", "Tiredness Blood Test", 80, [
    "Ferritin",
    "Vitamin B12",
    "TSH",
  ]),
  catalogueRow("beta", "Fatigue Check", 60, ["Ferritin", "Active B12"]),
  catalogueRow("lola", "Ferritin add-on", 10, ["Ferritin"], { is_addon: true }),
];
const words = "I feel tired. My name is Alex Example, alex@example.com";
const good = {
  summary: "You told us you feel tired. These tests measure ferritin and B12.",
  tests: [
    {
      ref: "t1",
      reason: "It measures ferritin, which shows your iron stores.",
    },
  ],
};

interface Answer {
  analysis: string;
  source: string;
  urgentAdvice: string | null;
  recommendedTests: { testName: string; price: number; provider: string }[];
  error?: string;
}

async function ask(
  site: Partial<FakeSite>,
  body: unknown,
  check: (
    answer: Answer,
    response: Response,
    recorded: Recorded,
  ) => void | Promise<void>,
) {
  await withFakeSite({ catalogue, ...site }, async (recorded) => {
    const response = await handler(post("ai-human-context", body));
    const answer = (await response.json()) as Answer;
    await settle();
    await check(answer, response, recorded);
  });
}

Deno.test(
  "Claude chooses from the shortlist and one row is logged",
  async () => {
    await ask(
      { gateway: () => claudeReply(good) },
      { query_text: words, gender: "female", age: 40 },
      (answer, response, { gateway, logs, prompts, otherWrites }) => {
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("cache-control"), "no-store");
        assert.equal(answer.source, "ai");
        assert.deepEqual(
          answer.recommendedTests.map(({ testName, price, provider }) => [
            testName,
            price,
            provider,
          ]),
          [["Tiredness Blood Test", 80, "alpha Ltd"]],
        );
        assert.equal(gateway.length, 1);
        assert.equal(gateway[0].model, "anthropic/claude-haiku-5-5");
        // A visitor waits for this answer, so the model does not think first.
        assert.deepEqual(gateway[0].thinking, { type: "disabled" });
        const sent = gateway[0].messages[0].content;
        assert.equal(/Alex|Example|alex@/.test(sent), false);
        assert.equal(sent.includes("add-on"), false);
        assert.equal(gateway[0].system.includes("tired"), false);
        assert.equal(logs.length, 1);
        assert.equal(logs[0].success, true);
        assert.equal(logs[0].model, "claude-haiku-5-5");
        assert.equal(logs[0].total_tokens, 1380);
        assert.equal(prompts.length, 1);
        assert.equal(/tired/.test(JSON.stringify([logs, prompts])), false);
        // Personal history is off: nothing about the visitor is stored.
        assert.deepEqual(otherWrites, []);
      },
    );
  },
);

Deno.test(
  "a failed call gives the rule-based answer and one failure row",
  async () => {
    const cases: [string, () => Response | Promise<Response>, string][] = [
      [
        "empty account",
        () => Response.json({}, { status: 402 }),
        "out_of_credits",
      ],
      [
        "refusal",
        () => claudeReply(good, { stop_reason: "refusal" }),
        "refused",
      ],
      [
        "cut off",
        () => claudeReply(good, { stop_reason: "max_tokens" }),
        "truncated",
      ],
      [
        "test it was not given",
        () => claudeReply({ ...good, tests: [{ ref: "t9", reason: "x" }] }),
        "invalid_output",
      ],
      ["not JSON", () => new Response("<html>"), "service_error"],
      [
        "no connection",
        () => Promise.reject(new TypeError("connection reset")),
        "network",
      ],
    ];
    for (const [name, gateway, failure] of cases)
      await ask(
        { gateway },
        { query_text: words },
        (answer, response, { logs }) => {
          assert.equal(response.status, 200, name);
          assert.equal(answer.source, "rules", name);
          assert.equal(answer.recommendedTests.length, 2, name);
          assert.equal(logs.length, 1, name);
          assert.equal(logs[0].success, false, name);
          assert.equal(logs[0].error_type, "ai_fallback_used", name);
          const metadata = logs[0].metadata as Record<string, unknown>;
          assert.equal(metadata.failure, failure, name);
        },
      );
  },
);

Deno.test(
  "the log names the rules that replaced words, never the words",
  async () => {
    await ask(
      {
        gateway: () =>
          claudeReply({
            ...good,
            summary: "You probably have anaemia, and this costs \u00a320.",
          }),
      },
      { query_text: words },
      (_answer, _response, { logs }) => {
        const metadata = logs[0].metadata as Record<string, unknown>;
        assert.equal(metadata.texts_replaced, 1);
        assert.equal(metadata.texts_checked, good.tests.length + 1);
        assert.equal(metadata.rule_diagnosis, 1);
        assert.equal(metadata.rule_money, 1);
        assert.doesNotMatch(JSON.stringify(metadata), /anaemia|20|probably/);
      },
    );
  },
);

Deno.test(
  "no call is made while paused, past the ceiling or without a key",
  async () => {
    const pause = {
      success: false,
      metadata: {
        route: "gateway",
        failure: "out_of_credits",
        pause_until: new Date(Date.now() + 60_000).toISOString(),
      },
    };
    const cases: [Partial<FakeSite>, string, boolean | null][] = [
      [{ recentLogs: [pause] }, "ai_paused", null],
      [{ paidCallsToday: 1000 }, "global_daily_limit_reached", null],
      [{ paidCallsUnreadable: true }, "global_daily_limit_unread", false],
      [{ gatewayKey: null }, "ai_fallback_used", false],
    ];
    for (const [site, type, success] of cases)
      await ask(site, { query_text: words }, (answer, _, { logs }) => {
        assert.equal(answer.source, "rules", type);
        assert.equal(answer.recommendedTests.length, 2, type);
        assert.deepEqual(
          logs.map((row) => [row.error_type, row.success]),
          [[type, success]],
        );
      });
  },
);

Deno.test(
  "urgent words come first, and someone at risk is not sold a test",
  async () => {
    await ask(
      { gateway: () => claudeReply(good) },
      { query_text: "tired with chest pain" },
      (answer) => assert.match(answer.urgentAdvice ?? "", /999/),
    );
    await ask(
      {},
      { query_text: "tired and I want to die" },
      (answer, _, seen) => {
        assert.deepEqual(answer.recommendedTests, []);
        assert.match(answer.urgentAdvice ?? "", /116 123/);
        assert.match(answer.analysis, /talking to someone matters more/);
        assert.deepEqual([seen.gateway.length, seen.logs.length], [0, 0]);
      },
    );
  },
);

Deno.test(
  "something urgent with no test topic gets the advice and no general checks",
  async () => {
    for (const [words, advice] of [
      ["I think I took too many tablets", /call 999.*NHS 111/],
      ["yellow eyes and dark urine", /urgent appointment/],
    ] as const)
      await ask({}, { query_text: words }, (answer, _, { gateway, logs }) => {
        assert.match(answer.urgentAdvice ?? "", advice);
        assert.match(answer.analysis, /this needs medical advice first/);
        assert.deepEqual(answer.recommendedTests, []);
        assert.deepEqual([gateway.length, logs.length], [0, 0]);
      });
  },
);

Deno.test(
  "bad requests, limits and a missing catalogue are answered plainly",
  async () => {
    // A failed read of the tests is not an AI failure, so it logs no AI row.
    const fresh = await captureHandler(() => import("./index.ts?down"));
    await withFakeSite({ catalogue, catalogueDown: true }, async ({ logs }) => {
      const response = await fresh(post("x", { query_text: words }));
      assert.equal(response.status, 503);
      await response.text();
      assert.equal(logs.length, 0);
    });
    for (const body of [
      "not json",
      {},
      { query_text: "ab" },
      { query_text: 5 },
    ])
      await ask({}, body, (answer, response, { logs }) => {
        assert.equal(response.status, 400);
        assert.equal(typeof answer.error, "string");
        assert.equal(logs.length, 0);
      });
    await ask(
      { minuteLimitReached: true },
      { query_text: words },
      (answer, response) => {
        assert.equal(response.status, 429);
        assert.match(answer.error ?? "", /wait a minute/);
      },
    );
    await ask(
      { dailyLimitReached: true },
      { query_text: words },
      (answer, response) => {
        assert.equal(response.status, 429);
        assert.match(answer.error ?? "", /tomorrow/);
      },
    );
    const preflight = await handler(
      new Request("https://functions.test/x", { method: "OPTIONS" }),
    );
    assert.equal(preflight.headers.has("access-control-allow-origin"), true);
    await preflight.text();
  },
);

Deno.test(
  "someone at risk gets help even past a limit or with the list down",
  async () => {
    await withFakeSite(
      { catalogue: [], catalogueDown: true, minuteLimitReached: true },
      async ({ gateway, logs, otherWrites }) => {
        const response = await handler(
          post("ai-human-context", {
            query_text: "I want to take my own life",
          }),
        );
        const answer = await response.json();
        assert.equal(response.status, 200);
        assert.match(answer.urgentAdvice, /999.*111.*116 123/);
        assert.deepEqual(answer.recommendedTests, []);
        assert.deepEqual([gateway, logs, otherWrites], [[], [], []]);
      },
    );
  },
);

Deno.test(
  "someone under 18 is pointed to a GP, with no test and no AI call",
  async () => {
    for (const age of [1, 16, 17])
      await ask({}, { query_text: words, age }, (answer, response, seen) => {
        assert.equal(response.status, 200);
        assert.deepEqual(answer.recommendedTests, []);
        assert.match(answer.analysis, /aged 18 and over.*GP/);
        assert.deepEqual([seen.gateway.length, seen.logs.length], [0, 0]);
      });
    // The guided quiz sends no age, only the visitor's own words.
    await ask(
      {},
      { query_text: "Path: Female | User Context: I am 15 and tired" },
      (answer, _, seen) => {
        assert.deepEqual(answer.recommendedTests, []);
        assert.match(answer.analysis, /aged 18 and over.*GP/);
        assert.equal(seen.gateway.length, 0);
      },
    );
    await ask(
      { gateway: () => claudeReply(good) },
      { query_text: words, age: 18 },
      (answer) => assert.equal(answer.recommendedTests.length > 0, true),
    );
  },
);

Deno.test(
  "a test for a child is never suggested, whoever asks and whatever else the words say",
  async () => {
    for (const [query_text, advice] of [
      ["my baby has a rash", /for adults.*NHS 111/],
      ["my 5 year old is tired", /for adults.*GP.*111.*999/],
      ["I am 40 and tired. I need an iron test for my son, he is 10", /GP/],
      ["Path: Female → Energy | User Context: it is for my toddler", /GP/],
      ["my 17 year old is tired and has chest pain", /call 999/],
    ] as const)
      await ask({}, { query_text, age: 40 }, (answer, response, seen) => {
        assert.equal(response.status, 200, query_text);
        assert.deepEqual(answer.recommendedTests, [], query_text);
        assert.match(answer.urgentAdvice ?? "", advice);
        assert.match(answer.analysis, /aged 18 and over.*GP/);
        assert.equal(/alpha|beta|£/.test(JSON.stringify(answer)), false);
        assert.deepEqual([seen.gateway.length, seen.logs.length], [0, 0]);
      });
    for (const query_text of [
      "my 25 year old son is tired",
      "tired since my baby was born",
      "tired and trying for a baby",
    ])
      await ask({ gatewayKey: null }, { query_text }, (answer) =>
        assert.equal(answer.recommendedTests.length > 0, true, query_text),
      );
  },
);

Deno.test(
  "each call to the model has a ceiling on tokens and a time limit",
  async () => {
    await ask(
      { gateway: () => claudeReply(good) },
      { query_text: words },
      (_, __, { gateway, limits }) => {
        assert.ok(gateway[0].max_tokens <= 2_000);
        assert.deepEqual(limits, [
          "ai-human-context",
          "ai-human-context-daily",
          "ai-human-context-paid-global-daily",
        ]);
      },
    );
  },
);

Deno.test(
  "a sold-out test is never suggested or offered to Claude, even as the best and cheapest match",
  async () => {
    // A copy of the handler of its own: the catalogue is held for minutes.
    const fresh = await captureHandler(() => import("./index.ts?stock"));
    const stock = (in_stock: boolean | null) => ({ in_stock });
    await withFakeSite(
      {
        catalogue: [
          catalogueRow(
            "alpha",
            "Tiredness Blood Test",
            5,
            ["Ferritin", "Vitamin B12", "TSH", "Vitamin D", "Haemoglobin"],
            stock(false),
          ),
          catalogueRow("beta", "Fatigue Check", 60, ["Ferritin"], stock(null)),
          catalogueRow("gamma", "Energy Check", 70, ["Ferritin"], stock(true)),
        ],
        gateway: () => claudeReply(good),
      },
      async ({ gateway }) => {
        const response = await fresh(post("x", { query_text: words }));
        const answer = (await response.json()) as Answer;
        await settle();
        assert.equal(response.status, 200);
        const names = answer.recommendedTests.map(({ testName }) => testName);
        assert.equal(names.length > 0, true);
        assert.equal(names.includes("Tiredness Blood Test"), false);
        const offered = gateway[0].messages[0].content;
        assert.equal(offered.includes("Tiredness Blood Test"), false);
        assert.equal(offered.includes("Fatigue Check"), true);
        assert.equal(offered.includes("Energy Check"), true);
      },
    );
  },
);

Deno.test(
  "a text may repeat what this visitor said, and add nothing",
  async () => {
    const summary =
      "You said your dad has diabetes. These tests measure ferritin and TSH.";
    for (const [query_text, kept] of [
      ["I feel tired and my dad has diabetes", true],
      ["I feel tired", false],
    ] as const)
      await ask(
        { gateway: () => claudeReply({ ...good, summary }) },
        { query_text },
        (answer) => {
          assert.equal(answer.source, "ai");
          assert.equal(answer.analysis === summary, kept, query_text);
        },
      );
  },
);
