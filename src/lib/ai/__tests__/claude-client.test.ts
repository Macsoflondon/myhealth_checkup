import { afterEach, describe, expect, it, vi } from "vitest";
import {
  askClaudeForJson,
  claudeAccess,
  claudePauseSeconds,
  classifyClaudeHttpError,
  claudeNextStep,
  CLAUDE_HAIKU,
  CLAUDE_SONNET,
  resolveClaudeAccess,
  routedModel,
  visitorClaudeAccess,
  type ClaudeJsonRequest,
} from "../../../../supabase/functions/_shared/claude";

const KEY = "lov-test-key-000000";
const GATEWAY = claudeAccess("gateway", KEY);
const VISITOR = "My name is Alex Example and I feel very tired all the time";

type Answer = { pick: number };

const request = (
  over: Partial<ClaudeJsonRequest<Answer>> = {},
): ClaudeJsonRequest<Answer> => ({
  model: CLAUDE_HAIKU,
  system: "Pick a test.",
  user: VISITOR,
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["pick"],
    properties: { pick: { type: "integer" } },
  },
  effort: "low",
  maxTokens: 800,
  timeoutMs: 8_000,
  parse: (value) =>
    typeof value === "object" &&
    value !== null &&
    typeof (value as Answer).pick === "number"
      ? (value as Answer)
      : null,
  ...over,
});

const reply = (
  over: Record<string, unknown> = {},
  headers: Record<string, string> = {},
) =>
  new Response(
    JSON.stringify({
      id: "msg_1",
      type: "message",
      role: "assistant",
      model: "anthropic/claude-haiku-5-5",
      content: [
        { type: "thinking", thinking: "", signature: "s" },
        { type: "text", text: '{"pick": 2}' },
      ],
      stop_reason: "end_turn",
      stop_details: null,
      usage: {
        input_tokens: 900,
        cache_read_input_tokens: 100,
        cache_creation_input_tokens: 0,
        output_tokens: 60,
      },
      ...over,
    }),
    { status: 200, headers: { "request-id": "req_1", ...headers } },
  );

const errorReply = (
  status: number,
  error: Record<string, unknown>,
  headers: Record<string, string> = {},
) =>
  new Response(JSON.stringify({ type: "error", error }), { status, headers });

/** A server that gives these answers in order and records each request. */
function server(...answers: (() => Response | Promise<Response>)[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const next = answers[calls.length - 1];
    if (!next) throw new Error("no more answers");
    return next();
  }) as typeof fetch;
  return { calls, fetchImpl };
}

const noSleep = { sleep: () => Promise.resolve() };

describe("Claude access", () => {
  const env = (values: Record<string, string>) => (name: string) =>
    values[name];

  it("prefers the owner's Anthropic key, then the gateway key", () => {
    expect(
      resolveClaudeAccess(
        env({ ANTHROPIC_API_KEY: " sk-own ", LOVABLE_API_KEY: "lov" }),
      ),
    ).toEqual({
      route: "anthropic",
      baseUrl: "https://api.anthropic.com/v1",
      apiKey: "sk-own",
    });
    expect(
      resolveClaudeAccess(
        env({ ANTHROPIC_API_KEY: "  ", LOVABLE_API_KEY: "lov" }),
      ),
    ).toMatchObject({ route: "gateway", apiKey: "lov" });
    expect(resolveClaudeAccess(env({}))).toBeNull();
  });

  it("sends a visitor's words through the gateway alone, whatever key is set", () => {
    expect(
      visitorClaudeAccess(
        env({ ANTHROPIC_API_KEY: "sk-own", LOVABLE_API_KEY: "lov" }),
      ),
    ).toMatchObject({ route: "gateway", apiKey: "lov" });
    expect(
      visitorClaudeAccess(env({ ANTHROPIC_API_KEY: "sk-own" })),
    ).toBeNull();
  });

  it("adds the gateway's model prefix on the gateway only", () => {
    expect(routedModel("gateway", CLAUDE_SONNET)).toBe(
      "anthropic/claude-sonnet-5-6",
    );
    expect(routedModel("anthropic", CLAUDE_HAIKU)).toBe("claude-haiku-5-5");
  });
});

describe("askClaudeForJson", () => {
  afterEach(() => vi.useRealTimers());

  it("sends the documented request and returns the checked answer", async () => {
    const { calls, fetchImpl } = server(() => reply());
    const result = await askClaudeForJson(request(), GATEWAY, {
      fetch: fetchImpl,
    });
    expect(result).toMatchObject({
      ok: true,
      value: { pick: 2 },
      model: "claude-haiku-5-5",
      usage: { inputTokens: 1000, outputTokens: 60 },
      attempts: 1,
      requestId: "req_1",
      route: "gateway",
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://ai.gateway.lovable.dev/v1/messages");
    const headers = new Headers(calls[0]?.init.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${KEY}`);
    expect(headers.get("anthropic-version")).toBe("2023-06-01");
    const body = JSON.parse(String(calls[0]?.init.body)) as Record<
      string,
      unknown
    >;
    // Exactly these fields: the current models reject temperature, top_p,
    // top_k and a prefilled assistant turn with a 400.
    expect(Object.keys(body).sort()).toEqual([
      "max_tokens",
      "messages",
      "model",
      "output_config",
      "system",
    ]);
    expect(body["model"]).toBe("anthropic/claude-haiku-5-5");
    expect(body["messages"]).toEqual([{ role: "user", content: VISITOR }]);
    expect(body["output_config"]).toMatchObject({
      effort: "low",
      format: { type: "json_schema" },
    });
  });

  it("turns thinking off for Claude Haiku 5.5 when asked, and never for Sonnet", async () => {
    const sent = async (over: Partial<ClaudeJsonRequest<Answer>>) => {
      const { calls, fetchImpl } = server(() => reply());
      await askClaudeForJson(request(over), GATEWAY, { fetch: fetchImpl });
      return JSON.parse(String(calls[0]?.init.body)) as Record<string, unknown>;
    };
    expect((await sent({ thinking: "off" }))["thinking"]).toEqual({
      type: "disabled",
    });
    expect("thinking" in (await sent({}))).toBe(false);
    // Claude Sonnet 5.6 always thinks and answers 400 to the setting.
    expect(
      "thinking" in (await sent({ thinking: "off", model: CLAUDE_SONNET })),
    ).toBe(false);
  });

  it("reads how many of the output tokens were thinking", async () => {
    const { fetchImpl } = server(() =>
      reply({
        usage: {
          input_tokens: 5021,
          output_tokens: 1164,
          output_tokens_details: { thinking_tokens: 790 },
        },
      }),
    );
    const result = await askClaudeForJson(request(), GATEWAY, {
      fetch: fetchImpl,
    });
    expect(result.usage).toEqual({
      inputTokens: 5021,
      outputTokens: 1164,
      thinkingTokens: 790,
    });
  });

  it("says when no key is set and sends nothing", async () => {
    const { calls, fetchImpl } = server(() => reply());
    const result = await askClaudeForJson(request(), null, {
      fetch: fetchImpl,
    });
    expect(result).toMatchObject({
      ok: false,
      failure: "not_configured",
      attempts: 0,
      route: null,
    });
    expect(calls).toHaveLength(0);
  });

  it.each([
    [
      402,
      { type: "billing_error", message: "Payment required" },
      "out_of_credits",
    ],
    [
      400,
      {
        type: "invalid_request_error",
        message: "Your credit balance is too low to access the API.",
      },
      "out_of_credits",
    ],
    [
      429,
      {
        type: "rate_limit_error",
        message: "You have reached your API usage limits",
        details: { error_code: "enforced_spend_limit_reached" },
      },
      "out_of_credits",
    ],
    [429, { type: "rate_limit_error", message: "Slow down" }, "rate_limited"],
    [
      401,
      { type: "authentication_error", message: "bad key" },
      "access_denied",
    ],
    [403, { type: "permission_error", message: "no" }, "access_denied"],
    [
      400,
      { type: "invalid_request_error", message: "bad schema" },
      "bad_request",
    ],
    [404, { type: "not_found_error", message: "model" }, "bad_request"],
  ])("does not try again after HTTP %i %o", async (status, error, failure) => {
    const { calls, fetchImpl } = server(
      () => errorReply(status, error),
      () => reply(),
    );
    const result = await askClaudeForJson(request(), GATEWAY, {
      fetch: fetchImpl,
      ...noSleep,
    });
    expect(result).toMatchObject({ ok: false, failure, httpStatus: status });
    expect(calls).toHaveLength(1);
  });

  it.each([
    [529, "overloaded"],
    [503, "overloaded"],
    [500, "service_error"],
    [504, "service_error"],
  ])("tries once more after HTTP %i, never twice", async (status, failure) => {
    const again = server(
      () => errorReply(status, { type: "x", message: "y" }),
      () => reply(),
    );
    expect(
      await askClaudeForJson(request(), GATEWAY, {
        fetch: again.fetchImpl,
        ...noSleep,
      }),
    ).toMatchObject({ ok: true, attempts: 2 });

    const down = server(
      () => errorReply(status, { type: "x", message: "y" }),
      () => errorReply(status, { type: "x", message: "y" }),
      () => reply(),
    );
    expect(
      await askClaudeForJson(request(), GATEWAY, {
        fetch: down.fetchImpl,
        ...noSleep,
      }),
    ).toMatchObject({ ok: false, failure, attempts: 2 });
    expect(down.calls).toHaveLength(2);
  });

  it("obeys x-should-retry and waits only as long as retry-after allows", async () => {
    const told = server(
      () =>
        errorReply(
          500,
          { type: "api_error", message: "z" },
          {
            "x-should-retry": "false",
          },
        ),
      () => reply(),
    );
    expect(
      await askClaudeForJson(request(), GATEWAY, {
        fetch: told.fetchImpl,
        ...noSleep,
      }),
    ).toMatchObject({ ok: false, failure: "service_error", attempts: 1 });

    const waits: number[] = [];
    const sleep = (ms: number) => {
      waits.push(ms);
      return Promise.resolve();
    };
    const short = server(
      () =>
        errorReply(
          429,
          { type: "rate_limit_error", message: "z" },
          {
            "retry-after": "2",
          },
        ),
      () => reply(),
    );
    expect(
      await askClaudeForJson(request(), GATEWAY, {
        fetch: short.fetchImpl,
        sleep,
      }),
    ).toMatchObject({ ok: true, attempts: 2 });
    expect(waits).toEqual([2000]);

    const long = server(
      () =>
        errorReply(
          429,
          { type: "rate_limit_error", message: "z" },
          {
            "retry-after": "30",
          },
        ),
      () => reply(),
    );
    expect(
      await askClaudeForJson(request(), GATEWAY, {
        fetch: long.fetchImpl,
        sleep,
      }),
    ).toMatchObject({
      ok: false,
      failure: "rate_limited",
      attempts: 1,
      retryAfterSeconds: 30,
    });
    expect(waits).toEqual([2000]);
  });

  it("does not start a second try that cannot finish in time", async () => {
    let clock = 0;
    const { calls, fetchImpl } = server(
      () => {
        // The first try used 5 of the 8 seconds, so 3 are too few.
        clock += 5_000;
        return errorReply(529, { type: "overloaded_error", message: "busy" });
      },
      () => reply(),
    );
    const result = await askClaudeForJson(request(), GATEWAY, {
      fetch: fetchImpl,
      now: () => clock,
      ...noSleep,
    });
    expect(result).toMatchObject({ failure: "overloaded", attempts: 1 });
    expect(calls).toHaveLength(1);
  });

  it("stops at the time limit, also when only the body hangs", async () => {
    vi.useFakeTimers();
    const hang = (signal: AbortSignal | null | undefined) =>
      new Promise<never>((_, reject) => {
        signal?.addEventListener("abort", () =>
          reject(new DOMException("Aborted", "AbortError")),
        );
      });
    for (const hangingBody of [false, true]) {
      const fetchImpl = ((_url: RequestInfo | URL, init?: RequestInit) =>
        hangingBody
          ? Promise.resolve({
              ok: true,
              status: 200,
              headers: new Headers(),
              text: () => hang(init?.signal),
            } as unknown as Response)
          : hang(init?.signal)) as typeof fetch;
      const pending = askClaudeForJson(request(), GATEWAY, {
        fetch: fetchImpl,
      });
      await vi.advanceTimersByTimeAsync(7_999);
      let settled = false;
      void pending.then(() => (settled = true));
      await vi.advanceTimersByTimeAsync(0);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(2);
      expect(await pending).toMatchObject({
        ok: false,
        failure: "timeout",
        attempts: 1,
      });
    }
  });

  it("names a refusal, a cut-off reply and an unusable one", async () => {
    const cases: [Record<string, unknown>, string, number][] = [
      [
        {
          stop_reason: "refusal",
          content: [],
          stop_details: { type: "refusal", category: "bio", explanation: "x" },
        },
        "refused",
        1,
      ],
      [{ stop_reason: "max_tokens" }, "truncated", 1],
      [{ stop_reason: "model_context_window_exceeded" }, "truncated", 1],
      [
        { stop_reason: "schema_enforcement_failed", content: [] },
        "invalid_output",
        2,
      ],
      [{ content: [{ type: "text", text: "Sorry, no" }] }, "invalid_output", 2],
      [
        { content: [{ type: "text", text: '{"pick":"two"}' }] },
        "invalid_output",
        2,
      ],
      [{ content: [] }, "invalid_output", 2],
      [{ content: "text", stop_reason: null }, "invalid_output", 2],
    ];
    for (const [body, failure, attempts] of cases) {
      const { fetchImpl } = server(
        () => reply(body),
        () => reply(body),
      );
      const result = await askClaudeForJson(request(), GATEWAY, {
        fetch: fetchImpl,
        ...noSleep,
      });
      expect(result, JSON.stringify(body)).toMatchObject({
        ok: false,
        failure,
        attempts,
        model: "claude-haiku-5-5",
      });
    }
  });

  it("adds up the tokens of both replies when the first was unusable", async () => {
    const { fetchImpl } = server(
      () => reply({ content: [{ type: "text", text: "no" }] }),
      () => reply(),
    );
    expect(
      await askClaudeForJson(request(), GATEWAY, {
        fetch: fetchImpl,
        ...noSleep,
      }),
    ).toMatchObject({
      ok: true,
      attempts: 2,
      usage: { inputTokens: 2000, outputTokens: 120 },
    });
  });

  it("reads the last text block and accepts a direct model name", async () => {
    const { fetchImpl } = server(() =>
      reply({
        model: "claude-haiku-5-5",
        content: [
          { type: "text", text: '{"pick": ' },
          { type: "text", text: '{"pick": 7}' },
        ],
      }),
    );
    expect(
      await askClaudeForJson(request(), claudeAccess("anthropic", "sk"), {
        fetch: fetchImpl,
      }),
    ).toMatchObject({ ok: true, value: { pick: 7 }, route: "anthropic" });
  });

  it("treats a broken connection and a page instead of JSON as faults", async () => {
    const down = server(
      () => Promise.reject(new TypeError(`fetch failed for ${KEY}`)),
      () => Promise.reject(new TypeError("fetch failed")),
    );
    const network = await askClaudeForJson(request(), GATEWAY, {
      fetch: down.fetchImpl,
      ...noSleep,
    });
    expect(network).toMatchObject({ failure: "network", attempts: 2 });

    const page = server(
      () => new Response("<html>busy</html>", { status: 200 }),
      () => new Response("<html>busy</html>", { status: 200 }),
    );
    expect(
      await askClaudeForJson(request(), GATEWAY, {
        fetch: page.fetchImpl,
        ...noSleep,
      }),
    ).toMatchObject({ failure: "service_error", attempts: 2 });
  });

  it("never repeats visitor text or the key in what it returns", async () => {
    const leaks = [
      errorReply(400, {
        type: "invalid_request_error",
        message: `messages.0.content: "${VISITOR}" is not allowed`,
      }),
      errorReply(400, {
        type: "invalid_request_error",
        message: `key ${KEY} is wrong`,
      }),
      errorReply(401, { type: "authentication_error", message: `bad ${KEY}` }),
      errorReply(500, { type: "api_error", message: VISITOR }),
    ];
    for (const leak of leaks) {
      const { fetchImpl } = server(
        () => leak.clone(),
        () => leak.clone(),
      );
      const text = JSON.stringify(
        await askClaudeForJson(request(), GATEWAY, {
          fetch: fetchImpl,
          ...noSleep,
        }),
      );
      expect(text).not.toContain("Alex Example");
      expect(text).not.toContain("tired");
      expect(text).not.toContain(KEY);
    }
  });

  it("keeps the service's own reason for a rejected schema", async () => {
    const { fetchImpl } = server(() =>
      errorReply(400, {
        type: "invalid_request_error",
        message:
          "output_config.format.schema: For 'array' type, property 'maxItems' is not supported",
      }),
    );
    const result = await askClaudeForJson(request(), GATEWAY, {
      fetch: fetchImpl,
    });
    expect(!result.ok && result.message).toBe(
      "The AI service rejected the request. HTTP 400. output_config.format.schema: For 'array' type, property 'maxItems' is not supported",
    );
  });
});

describe("pauses and classification", () => {
  it("pauses everyone for account and service faults, not for one bad request", () => {
    expect(claudePauseSeconds("out_of_credits")).toBe(600);
    expect(claudePauseSeconds("access_denied")).toBe(600);
    expect(claudePauseSeconds("rate_limited")).toBe(60);
    expect(claudePauseSeconds("rate_limited", 5)).toBe(30);
    expect(claudePauseSeconds("rate_limited", 90_000)).toBe(600);
    expect(claudePauseSeconds("timeout")).toBe(60);
    for (const failure of [
      "not_configured",
      "refused",
      "truncated",
      "invalid_output",
      "bad_request",
    ] as const)
      expect(claudePauseSeconds(failure)).toBe(0);
  });

  it("classifies a reply with no readable body by its status", () => {
    expect(classifyClaudeHttpError(402, undefined)).toBe("out_of_credits");
    expect(
      classifyClaudeHttpError(429, {
        error: {
          type: "rate_limit_error",
          details: { error_code: "contract_spend_limit_reached" },
        },
      }),
    ).toBe("out_of_credits");
    expect(classifyClaudeHttpError(429, "text")).toBe("rate_limited");
    expect(classifyClaudeHttpError(502, null)).toBe("service_error");
    expect(classifyClaudeHttpError(418, {})).toBe("bad_request");
  });
});

describe("claudeNextStep", () => {
  it("names the account that pays on each route", () => {
    expect(claudeNextStep("out_of_credits", "gateway")).toContain("Lovable");
    expect(claudeNextStep("out_of_credits", "anthropic")).toContain(
      "Claude Console",
    );
    expect(claudeNextStep("not_configured", null)).toContain("LOVABLE_API_KEY");
  });
});
