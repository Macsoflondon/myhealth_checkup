import { afterEach, describe, expect, it, vi } from "vitest";
import { catalogueReader } from "../../../../supabase/functions/_shared/catalogue";
import {
  claudeAccess,
  CLAUDE_HAIKU,
} from "../../../../supabase/functions/_shared/claude";
import {
  ANSWER_WITHIN_MS,
  askClaudeForVisitor,
  timeLeftForClaude,
  type VisitorAiRequest,
} from "../../../../supabase/functions/_shared/public-ai";

const WORDS = "I feel tired and my secret is 42";
const reply = (value: unknown) =>
  Response.json({
    model: "anthropic/claude-haiku-5-5",
    stop_reason: "end_turn",
    content: [{ type: "text", text: JSON.stringify(value) }],
    usage: { input_tokens: 10, output_tokens: 5 },
  });

/** A gateway and a database that record what they are sent. */
function world(gateway: () => Response) {
  const calls: string[] = [];
  const rows: Record<string, unknown>[] = [];
  const prompts: Record<string, unknown>[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("/messages")) {
      calls.push(String(init?.body));
      return gateway();
    }
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    (url.includes("ai_prompt_versions") ? prompts : rows).push(body);
    return new Response(null, { status: 201 });
  }) as typeof fetch;
  return { calls, rows, prompts, fetchImpl };
}

let version = 0;
const request = (
  fetchImpl: typeof fetch,
  over: Partial<VisitorAiRequest<number>> = {},
): VisitorAiRequest<number> => ({
  store: { url: "https://db.test", serviceKey: "key", fetch: fetchImpl },
  access: claudeAccess("gateway", "lov-key"),
  pause: null,
  reserve: async () => "reserved",
  startedAt: Date.now(),
  log: {
    jobType: "tool",
    promptVersion: `v${++version}`,
    metadata: { offered: 4 },
  },
  ask: {
    model: CLAUDE_HAIKU,
    system: "Pick one.",
    user: WORDS,
    schema: { type: "object" },
    effort: "low",
    maxTokens: 500,
    parse: (value) =>
      typeof (value as { n?: unknown }).n === "number"
        ? (value as { n: number }).n
        : null,
  },
  describe: (n) => ({ picked: n }),
  ...over,
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("askClaudeForVisitor", () => {
  afterEach(() => vi.restoreAllMocks());

  it("returns the answer, logs one row and keeps the prompt text once", async () => {
    const { calls, rows, prompts, fetchImpl } = world(() => reply({ n: 2 }));
    expect(await askClaudeForVisitor(request(fetchImpl))).toBe(2);
    await settle();
    expect(calls).toHaveLength(1);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      job_type: "tool",
      model: "claude-haiku-5-5",
      success: true,
      error_type: null,
      total_tokens: 15,
      metadata: { offered: 4, picked: 2 },
    });
    expect(prompts).toMatchObject([
      { prompt_key: "tool", content: "Pick one." },
    ]);
    expect(JSON.stringify([rows, prompts])).not.toContain("secret");
  });

  it("answers null and logs one failure when the account is empty", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { calls, rows, fetchImpl } = world(() =>
      Response.json({ error: { message: "x" } }, { status: 402 }),
    );
    expect(await askClaudeForVisitor(request(fetchImpl))).toBeNull();
    await settle();
    expect(calls).toHaveLength(1);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      success: false,
      error_type: "ai_fallback_used",
      metadata: { failure: "out_of_credits", offered: 4 },
    });
  });

  it("makes no call while a pause holds or past the daily ceiling", async () => {
    const paused = world(() => reply({ n: 1 }));
    const reserve = vi.fn(async () => "reserved" as const);
    expect(
      await askClaudeForVisitor(
        request(paused.fetchImpl, {
          reserve,
          pause: { until: new Date(), failure: "out_of_credits" },
        }),
      ),
    ).toBeNull();
    await settle();
    expect(reserve).not.toHaveBeenCalled();
    expect(paused.calls).toHaveLength(0);
    expect(paused.rows).toMatchObject([
      {
        success: null,
        error_type: "ai_paused",
        model: null,
        metadata: { failure: "out_of_credits" },
      },
    ]);

    const full = world(() => reply({ n: 1 }));
    expect(
      await askClaudeForVisitor(
        request(full.fetchImpl, { reserve: async () => "full" }),
      ),
    ).toBeNull();
    await settle();
    expect(full.calls).toHaveLength(0);
    expect(full.rows).toMatchObject([
      { success: null, error_type: "global_daily_limit_reached" },
    ]);

    // A counter that cannot be read is a fault, not a full day.
    const unread = world(() => reply({ n: 1 }));
    expect(
      await askClaudeForVisitor(
        request(unread.fetchImpl, { reserve: async () => "unavailable" }),
      ),
    ).toBeNull();
    await settle();
    expect(unread.calls).toHaveLength(0);
    expect(unread.rows).toMatchObject([
      { success: false, error_type: "global_daily_limit_unread" },
    ]);
  });

  it("spends nothing and says so in the log when no key is set", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { calls, rows, prompts, fetchImpl } = world(() => reply({ n: 1 }));
    const reserve = vi.fn(async () => "reserved" as const);
    expect(
      await askClaudeForVisitor(request(fetchImpl, { access: null, reserve })),
    ).toBeNull();
    await settle();
    expect(reserve).not.toHaveBeenCalled();
    expect([calls.length, prompts.length]).toEqual([0, 0]);
    expect(rows).toMatchObject([
      { success: false, metadata: { failure: "not_configured" } },
    ]);
  });

  it("gives Claude what is left of eight seconds, and a fair chance", () => {
    expect(ANSWER_WITHIN_MS).toBe(8_000);
    expect(timeLeftForClaude(0, 500)).toBe(7_200);
    expect(timeLeftForClaude(0, 7_000)).toBe(3_000);
  });
});

describe("catalogueReader", () => {
  const rows = (n: number, from = 0) =>
    Array.from({ length: n }, (_, i) => ({ id: `t${from + i}` }));

  it("reads every page and holds the copy for five minutes", async () => {
    const urls: URL[] = [];
    const store = {
      url: "https://db.test",
      key: "sb_secret_x",
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        urls.push(new URL(String(input)));
        expect(new Headers(init?.headers).has("authorization")).toBe(false);
        const offset = Number(urls.at(-1)?.searchParams.get("offset"));
        return Response.json(offset === 0 ? rows(1000) : rows(39, 1000));
      }) as typeof fetch,
    };
    const read = catalogueReader("id, test_name");
    expect(await read(store, 0)).toHaveLength(1039);
    expect(urls.map((url) => url.searchParams.get("offset"))).toEqual([
      "0",
      "1000",
    ]);
    expect(urls[0]?.searchParams.get("select")).toBe("id,test_name");
    await read(store, 4 * 60_000);
    expect(urls).toHaveLength(2);
    await read(store, 6 * 60_000);
    expect(urls).toHaveLength(4);
  });

  it("uses a recent copy when a read fails, and never an empty list", async () => {
    let answer = () => Response.json(rows(3));
    const store = {
      url: "https://db.test",
      key: "k",
      fetch: (async () => answer()) as typeof fetch,
    };
    const read = catalogueReader("id");
    await read(store, 0);
    answer = () => new Response("down", { status: 500 });
    expect(await read(store, 30 * 60_000)).toHaveLength(3);
    await expect(read(store, 61 * 60_000)).rejects.toThrow("500");
    answer = () => Response.json([]);
    await expect(catalogueReader("id")(store, 0)).rejects.toThrow("no tests");
  });
});
