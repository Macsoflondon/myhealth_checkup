import { describe, expect, it, vi } from "vitest";
import {
  claudeAccess,
  CLAUDE_SONNET,
} from "../../../../supabase/functions/_shared/claude";
import {
  openClaudeTurn,
  type ClaudeTurnRequest,
} from "../../../../supabase/functions/_shared/claude-stream";

const KEY = "lov-test-key-000000";
const GATEWAY = claudeAccess("gateway", KEY);

const request = (over: Partial<ClaudeTurnRequest> = {}): ClaudeTurnRequest => ({
  model: CLAUDE_SONNET,
  system: "Help visitors.",
  messages: [{ role: "user", content: "Which tests include ferritin?" }],
  tools: [
    {
      name: "search_tests",
      description: "Search.",
      input_schema: { type: "object" },
    },
  ],
  mayUseTools: true,
  effort: "low",
  maxTokens: 4_000,
  timeoutMs: 5_000,
  signal: new AbortController().signal,
  ...over,
});

const start = (index: number, content_block: Record<string, unknown>) => ({
  type: "content_block_start",
  index,
  content_block,
});
const delta = (index: number, value: Record<string, unknown>) => ({
  type: "content_block_delta",
  index,
  delta: value,
});
const opening = {
  type: "message_start",
  message: {
    model: "anthropic/claude-sonnet-5-6",
    usage: {
      input_tokens: 900,
      cache_read_input_tokens: 100,
      output_tokens: 1,
    },
  },
};
const ending = (stop_reason: string, extra: Record<string, unknown> = {}) => [
  {
    type: "message_delta",
    delta: { stop_reason, ...extra },
    usage: { output_tokens: 60 },
  },
  { type: "message_stop" },
];

/** A reply sent in pieces that cut across lines, events and characters. */
function streamed(events: unknown[], { cut = 7, close = true } = {}) {
  const bytes = new TextEncoder().encode(
    events
      .map((event) =>
        typeof event === "string"
          ? event
          : `event: x\r\ndata: ${JSON.stringify(event)}\r\n\r\n`,
      )
      .join(""),
  );
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (let at = 0; at < bytes.length; at += cut)
          controller.enqueue(bytes.slice(at, at + cut));
        if (close) controller.close();
      },
    }),
    { headers: { "x-lovable-aig-run-id": "run_1" } },
  );
}

async function run(
  answer: () => Response | Promise<Response>,
  over: Partial<ClaudeTurnRequest> = {},
) {
  const fetcher = vi.fn<typeof fetch>((_, init) =>
    Promise.race([
      Promise.resolve().then(answer),
      new Promise<Response>((_, reject) => {
        const gone = () => reject(new DOMException("gone", "AbortError"));
        if (init?.signal?.aborted) gone();
        init?.signal?.addEventListener("abort", gone);
      }),
    ]),
  );
  const opened = await openClaudeTurn(request(over), GATEWAY, {
    fetch: fetcher,
  });
  const sent = JSON.parse(
    String(fetcher.mock.calls[0]?.[1]?.body ?? "null"),
  ) as Record<string, unknown>;
  if (!opened.ok) return { text: [], result: opened, sent, fetcher, opened };
  const text: string[] = [];
  const reader = opened.read();
  for (;;) {
    const next = await reader.next();
    if (next.done) return { text, result: next.value, sent, fetcher, opened };
    text.push(next.value);
  }
}

describe("openClaudeTurn", () => {
  it("sends a native streaming request with the gateway key as a bearer", async () => {
    const { sent, fetcher, opened } = await run(
      () => streamed([opening, ...ending("end_turn")]),
      { runId: "run_0" },
    );
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe("https://ai.gateway.lovable.dev/v1/messages");
    const headers = new Headers(init?.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${KEY}`);
    expect(headers.get("anthropic-version")).toBe("2023-06-01");
    expect(headers.get("x-lovable-aig-run-id")).toBe("run_0");
    expect(sent).toMatchObject({
      model: "anthropic/claude-sonnet-5-6",
      stream: true,
      max_tokens: 4000,
      tool_choice: { type: "auto" },
      output_config: { effort: "low" },
    });
    // Sonnet 5.6 answers 400 to each of these.
    for (const rejected of ["temperature", "top_p", "top_k", "thinking"])
      expect(sent).not.toHaveProperty(rejected);
    expect(opened.ok && opened.runId).toBe("run_1");
    const last = await run(() => streamed([opening, ...ending("end_turn")]), {
      mayUseTools: false,
    });
    expect(last.sent["tool_choice"]).toEqual({ type: "none" });
  });

  it("gives text as it arrives, whole characters only, and the usage", async () => {
    const { text, result } = await run(() =>
      streamed(
        [
          opening,
          { type: "ping" },
          { type: "something_new", index: 0 },
          start(0, { type: "thinking", thinking: "", signature: "" }),
          delta(0, { type: "thinking_delta", thinking: "" }),
          delta(0, { type: "signature_delta", signature: "sig" }),
          start(1, { type: "text", text: "" }),
          delta(1, { type: "text_delta", text: "It costs £45" }),
          delta(1, { type: "text_delta", text: ".\n\nAn “at-home” kit." }),
          ...ending("end_turn"),
        ],
        { cut: 1 },
      ),
    );
    expect(text).toEqual(["It costs £45", ".\n\nAn “at-home” kit."]);
    expect(result).toMatchObject({
      ok: true,
      model: "claude-sonnet-5-6",
      usage: { inputTokens: 1000, outputTokens: 60 },
      value: {
        toolCalls: [],
        content: [
          { type: "thinking", thinking: "", signature: "sig" },
          { type: "text", text: "It costs £45.\n\nAn “at-home” kit." },
        ],
      },
    });
  });

  it("drops a text block with nothing in it, which the next request would refuse", async () => {
    const { result } = await run(() =>
      streamed([
        opening,
        start(0, { type: "thinking", thinking: "", signature: "" }),
        delta(0, { type: "signature_delta", signature: "sig" }),
        start(1, { type: "text", text: "" }),
        start(2, {
          type: "tool_use",
          id: "tool_1",
          name: "search_tests",
          input: {},
        }),
        delta(2, { type: "input_json_delta", partial_json: "{}" }),
        ...ending("tool_use"),
      ]),
    );
    expect(result.ok && result.value.content.map(({ type }) => type)).toEqual([
      "thinking",
      "tool_use",
    ]);
  });

  it("keeps a tool request whole, with its thinking, ready to send back", async () => {
    const { result } = await run(() =>
      streamed([
        opening,
        start(0, { type: "thinking", thinking: "", signature: "" }),
        delta(0, { type: "signature_delta", signature: "sig" }),
        start(1, {
          type: "tool_use",
          id: "tool_1",
          name: "search_tests",
          input: {},
        }),
        delta(1, { type: "input_json_delta", partial_json: "" }),
        delta(1, { type: "input_json_delta", partial_json: '{"query": "fer' }),
        delta(1, { type: "input_json_delta", partial_json: 'ritin"}' }),
        start(2, {
          type: "tool_use",
          id: "tool_2",
          name: "search_tests",
          input: {},
        }),
        delta(2, { type: "input_json_delta", partial_json: "{broken" }),
        ...ending("tool_use"),
      ]),
    );
    expect(result.ok && result.value.toolCalls).toEqual([
      { id: "tool_1", name: "search_tests", input: { query: "ferritin" } },
      { id: "tool_2", name: "search_tests", input: {} },
    ]);
    expect(result.ok && result.value.content.slice(0, 2)).toEqual([
      { type: "thinking", thinking: "", signature: "sig" },
      {
        type: "tool_use",
        id: "tool_1",
        name: "search_tests",
        input: { query: "ferritin" },
      },
    ]);
  });

  it("names each failure before or during a reply", async () => {
    const half = [
      opening,
      start(0, { type: "text", text: "" }),
      delta(0, { type: "text_delta", text: "Half a" }),
    ];
    const cases: [string, () => Response][] = [
      ["out_of_credits", () => Response.json({}, { status: 402 })],
      [
        "rate_limited",
        () =>
          Response.json({}, { status: 429, headers: { "retry-after": "9" } }),
      ],
      ["access_denied", () => Response.json({}, { status: 401 })],
      ["overloaded", () => new Response("busy", { status: 529 })],
      ["network", () => streamed(half)],
      ["network", () => streamed([...half, "data: {oops\n\n"])],
      [
        "overloaded",
        () =>
          streamed([
            ...half,
            { type: "error", error: { type: "overloaded_error" } },
          ]),
      ],
      ["truncated", () => streamed([...half, ...ending("max_tokens")])],
      ["invalid_output", () => streamed([...half, ...ending("tool_use")])],
      [
        "refused",
        () =>
          streamed([
            ...half,
            ...ending("refusal", { stop_details: { category: "cyber" } }),
          ]),
      ],
    ];
    for (const [failure, answer] of cases) {
      const { result } = await run(answer);
      expect(result.ok ? "ok" : result.failure).toBe(failure);
      expect(JSON.stringify(result)).not.toMatch(/ferritin|lov-test-key/);
    }
    const limited = await run(cases[1]![1]);
    expect(limited.result).toMatchObject({ retryAfterSeconds: 9 });
    const none = await openClaudeTurn(request(), null);
    expect(none).toMatchObject({
      ok: false,
      failure: "not_configured",
      route: null,
    });
  });

  it("stops at the time limit, and tells it apart from a visitor who left", async () => {
    const never = () => new Promise<Response>(() => undefined);
    const late = await run(never, { timeoutMs: 20 });
    expect(late.result).toMatchObject({ ok: false, failure: "timeout" });

    const leaving = new AbortController();
    setTimeout(() => leaving.abort(), 20);
    const left = await run(never, { signal: leaving.signal });
    expect(left.result).toMatchObject({ ok: false, failure: "cancelled" });

    // Closing the reader early ends the paid request too.
    let sent: AbortSignal | null | undefined;
    const opened = await openClaudeTurn(request(), GATEWAY, {
      fetch: vi.fn<typeof fetch>((_, init) => {
        sent = init?.signal;
        return Promise.resolve(
          streamed([opening, start(0, { type: "text", text: "Hello" })], {
            close: false,
          }),
        );
      }),
    });
    if (!opened.ok) throw new Error("not opened");
    const reader = opened.read();
    expect((await reader.next()).value).toBe("Hello");
    await reader.return(undefined as never);
    expect(sent?.aborted).toBe(true);
  });
});
