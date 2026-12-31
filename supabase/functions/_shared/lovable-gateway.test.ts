import { strict as assert } from "node:assert";
import { askGateway, type GatewayRequest } from "./lovable-gateway.ts";
import { gatewayAnswer } from "./testing/fake-account-site.ts";

const request: GatewayRequest = {
  model: "google/gemini-3-flash-preview",
  system: "Be brief.",
  user: "{}",
  schema: { type: "object", properties: {} },
  maxTokens: 500,
  timeoutMs: 40,
};
const ask = (fetchFn: typeof fetch, key: string | undefined = "key") =>
  askGateway(request, key, fetchFn);

Deno.test(
  "a request carries the ceiling on tokens and a time limit",
  async () => {
    let sent: RequestInit | undefined;
    const result = await ask((_, init) => {
      sent = init;
      return Promise.resolve(gatewayAnswer({ a: 1 }));
    });
    assert.deepEqual(result, { ok: true, value: { a: 1 } });
    assert.equal(JSON.parse(String(sent?.body)).max_tokens, 500);
    assert.ok(sent?.signal instanceof AbortSignal);
    // Let the timer behind the signal end inside this test.
    await new Promise((resolve) => setTimeout(resolve, 50));
  },
);

Deno.test("a service that never answers is given up on in time", async () => {
  // The limit is read, not timed: a busy machine cannot fail this test.
  const timeout = AbortSignal.timeout;
  const limits: number[] = [];
  const clock = new AbortController();
  AbortSignal.timeout = (ms) => {
    limits.push(ms);
    return clock.signal;
  };
  try {
    const result = await ask(
      (_, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("gone", "AbortError")),
          );
          clock.abort(new DOMException("late", "TimeoutError"));
        }),
    );
    assert.deepEqual(result, { ok: false, failure: "timeout" });
    assert.deepEqual(limits, [request.timeoutMs]);
  } finally {
    AbortSignal.timeout = timeout;
  }
});

Deno.test(
  "each failure is one word and holds nothing the service said",
  async () => {
    const cases: [string, () => Promise<Response>][] = [
      ["rate_limited", async () => new Response("secret", { status: 429 })],
      ["out_of_credits", async () => new Response("secret", { status: 402 })],
      ["service_error", async () => new Response("secret", { status: 500 })],
      ["service_error", () => Promise.reject(new TypeError("secret"))],
      ["service_error", async () => new Response("<html>secret")],
      ["truncated", async () => gatewayAnswer({ a: 1 }, "length")],
      ["invalid_output", async () => Response.json({ choices: [] })],
      ["invalid_output", async () => Response.json(null)],
      [
        "invalid_output",
        async () =>
          Response.json({ choices: [{ message: { content: "secret" } }] }),
      ],
      [
        "invalid_output",
        async () =>
          Response.json({
            choices: [
              {
                message: {
                  tool_calls: [{ function: { arguments: "{secret" } }],
                },
              },
            ],
          }),
      ],
    ];
    for (const [failure, answer] of cases)
      assert.deepEqual(await ask(answer), { ok: false, failure });
    let sent = 0;
    const none = await askGateway(request, undefined, () => {
      sent++;
      return Promise.resolve(gatewayAnswer({}));
    });
    assert.deepEqual(
      [none, sent],
      [{ ok: false, failure: "not_configured" }, 0],
    );
    await new Promise((resolve) => setTimeout(resolve, 60));
  },
);
