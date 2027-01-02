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
import type { GapResponse } from "./analysis.ts";

const handler = await captureHandler(() => import("./index.ts"));

// One provider for each area, so a neutral list must hold them all.
const catalogue = [
  catalogueRow("alpha", "Thyroid Blood Test", 50, ["TSH", "Free T4"]),
  catalogueRow("beta", "Thyroid Check", 40, ["TSH", "Free T4"]),
  catalogueRow("gamma", "Cholesterol Blood Test", 30, ["Total cholesterol"]),
  catalogueRow("edge", "Iron Blood Test", 25, ["Ferritin", "Iron"]),
];
const person = {
  age: 52,
  gender: "female",
  lifestyle: "moderate",
  lastCheckupYears: "never",
  existingConditions: "My name is Alex Example and I am always cold",
};

const good = {
  summary: "You told us you are always cold. These areas fit that best.",
  areas: [
    {
      id: "thyroid",
      why: "Your thyroid affects how warm you feel.",
      tests: ["thyroid-1"],
    },
    { id: "invented", why: "Made up.", tests: [] },
  ],
};

async function ask(
  site: Partial<FakeSite>,
  body: unknown,
  check: (
    answer: GapResponse & { error?: string },
    response: Response,
    recorded: Recorded,
  ) => void,
) {
  await withFakeSite({ catalogue, ...site }, async (recorded) => {
    const response = await handler(post("hidden-gap-detector", body));
    const answer = await response.json();
    await settle();
    check(answer, response, recorded);
  });
}

Deno.test("a visitor who is not signed in gets Claude's choice", async () => {
  await ask(
    { gateway: () => claudeReply(good) },
    person,
    (answer, response, { gateway, logs, otherWrites }) => {
      assert.equal(response.status, 200);
      assert.equal(answer.source, "ai");
      assert.deepEqual(
        answer.first.map(({ id, tests }) => [id, tests.map((t) => t.provider)]),
        [["thyroid", ["beta Ltd"]]],
      );
      assert.equal(
        answer.others.some(({ id }) => id === "invented"),
        false,
      );
      assert.equal(gateway[0].model, "anthropic/claude-haiku-5-5");
      // A visitor waits for this answer, so the model does not think first.
      assert.deepEqual(gateway[0].thinking, { type: "disabled" });
      const sent = gateway[0].messages[0].content;
      assert.equal(/Alex|Example/.test(sent), false);
      assert.equal(sent.includes("always cold"), true);
      assert.equal(gateway[0].system.includes("always cold"), false);
      assert.deepEqual(
        logs.map((row) => [row.job_type, row.success]),
        [["hidden-gap-detector", true]],
      );
      assert.equal(JSON.stringify(logs).includes("cold"), false);
      assert.deepEqual(otherWrites, []);
    },
  );
});

Deno.test(
  "without Claude the stated rules answer, for every provider",
  async () => {
    for (const site of [
      { gateway: () => Response.json({}, { status: 402 }) },
      { gatewayKey: null },
      { paidCallsToday: 1000 },
    ])
      await ask(site, person, (answer, response, { logs }) => {
        assert.equal(response.status, 200);
        assert.equal(answer.source, "rules");
        assert.equal(logs.length, 1);
        assert.notEqual(logs[0].success, true);
        const shown = [...answer.first, ...answer.others].flatMap(({ tests }) =>
          tests.map((test) => test.providerId),
        );
        assert.deepEqual([...new Set(shown)].sort(), [
          "alpha",
          "beta",
          "edge",
          "gamma",
        ]);
      });
  },
);

Deno.test("limits, bad input and words that need help come first", async () => {
  await ask({ minuteLimitReached: true }, person, (answer, response) => {
    assert.equal(response.status, 429);
    assert.match(answer.error ?? "", /wait a minute/);
  });
  for (const body of ["nope", {}, { ...person, age: 101 }])
    await ask({}, body, (_, response, { logs }) => {
      assert.equal(response.status, 400);
      assert.equal(logs.length, 0);
    });
  await ask(
    {},
    { ...person, existingConditions: "I want to end my life" },
    (answer, _, { gateway, logs }) => {
      assert.match(answer.urgentAdvice ?? "", /116 123/);
      assert.deepEqual([answer.first, answer.others], [[], []]);
      assert.deepEqual([gateway.length, logs.length], [0, 0]);
    },
  );
});

Deno.test(
  "a check for someone under 18 gets a GP message, with no area, test or AI call",
  async () => {
    for (const body of [
      { ...person, age: 12 },
      { ...person, age: 17, existingConditions: null },
      { age: 5 },
      { ...person, existingConditions: "my 5 year old is always tired" },
      { ...person, existingConditions: "it is for my toddler" },
    ])
      await ask({}, body, (answer, response, { gateway, logs }) => {
        assert.equal(response.status, 200);
        assert.match(answer.summary, /aged 18 and over.*GP/);
        assert.deepEqual(
          [answer.first, answer.others, answer.nhsChecks, answer.total],
          [[], [], [], 0],
        );
        assert.match(answer.medicalDisclaimer, /not medical advice/);
        assert.deepEqual([gateway.length, logs.length], [0, 0]);
      });
    await ask(
      {},
      { ...person, age: 12, existingConditions: "I want to end my life" },
      (answer) => {
        assert.match(answer.urgentAdvice ?? "", /116 123/);
        assert.match(answer.summary, /talking to someone matters more/);
      },
    );
    await ask(
      { gatewayKey: null },
      { ...person, existingConditions: "my 25 year old son has asthma" },
      (answer) => assert.equal(answer.first.length > 0, true),
    );
  },
);

Deno.test(
  "someone at risk gets help even past a limit or with the list down",
  async () => {
    await withFakeSite(
      { catalogue: [], catalogueDown: true, minuteLimitReached: true },
      async ({ gateway, logs, otherWrites }) => {
        const response = await handler(
          post("hidden-gap-detector", {
            age: 40,
            gender: "female",
            existingConditions: "I want to take my own life",
          }),
        );
        const answer = await response.json();
        assert.equal(response.status, 200);
        assert.match(answer.urgentAdvice, /999.*111.*116 123/);
        assert.deepEqual(answer.first, []);
        assert.deepEqual([gateway, logs, otherWrites], [[], [], []]);
      },
    );
  },
);

Deno.test(
  "a sold-out test is never listed under an area, even as the cheapest",
  async () => {
    const fresh = await captureHandler(() => import("./index.ts?stock"));
    await withFakeSite(
      {
        catalogue: [
          catalogueRow("alpha", "Thyroid Blood Test", 5, ["TSH", "Free T4"], {
            in_stock: false,
          }),
          catalogueRow("beta", "Thyroid Check", 40, ["TSH", "Free T4"], {
            in_stock: null,
          }),
          ...catalogue.slice(2),
        ],
        gatewayKey: null,
      },
      async () => {
        const response = await fresh(post("x", person));
        const answer = (await response.json()) as GapResponse;
        await settle();
        const providers = [...answer.first, ...answer.others].flatMap(
          ({ tests }) => tests.map(({ provider }) => provider),
        );
        assert.equal(providers.includes("beta Ltd"), true);
        assert.equal(providers.includes("alpha Ltd"), false);
      },
    );
  },
);

Deno.test(
  "a text may repeat what this person typed, and add nothing",
  async () => {
    const summary =
      "You said your dad has diabetes. These areas fit that best.";
    for (const [existingConditions, kept] of [
      ["my dad has diabetes", true],
      ["always cold", false],
    ] as const)
      await ask(
        { gateway: () => claudeReply({ ...good, summary }) },
        { ...person, existingConditions },
        (answer) => {
          assert.equal(answer.source, "ai");
          assert.equal(answer.summary === summary, kept, existingConditions);
        },
      );
  },
);
