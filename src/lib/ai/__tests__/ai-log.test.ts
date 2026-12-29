import { describe, expect, it, vi } from "vitest";
import {
  aiCallRow,
  countAiCalls,
  aiSkippedRow,
  pauseFromRows,
  readAiPause,
  registerPromptVersion,
  writeAiLog,
} from "../../../../supabase/functions/_shared/ai-log";
import type {
  ClaudeError,
  ClaudeSuccess,
} from "../../../../supabase/functions/_shared/claude";

const now = Date.parse("2026-12-29T10:00:00Z");
const at = (seconds: number) => new Date(now + seconds * 1000).toISOString();

const context = {
  jobType: "ai-human-context",
  promptVersion: "test-finder-1",
  metadata: { recommendations_count: 3 },
};

const answered: ClaudeSuccess<unknown> = {
  ok: true,
  value: { secret: "answer text" },
  model: "claude-haiku-5-5",
  usage: { inputTokens: 1000, outputTokens: 60 },
  route: "gateway",
  latencyMs: 2100,
  attempts: 1,
  requestId: "req_1",
};

const failed: ClaudeError = {
  ok: false,
  failure: "out_of_credits",
  message: "The AI account is out of credits. HTTP 402.",
  httpStatus: 402,
  model: "claude-haiku-5-5",
  usage: null,
  retryAfterSeconds: null,
  route: "gateway",
  latencyMs: 300,
  attempts: 1,
  requestId: null,
};

describe("AI log rows", () => {
  it("records an answered call with its model, prompt version and tokens", () => {
    const row = aiCallRow(context, answered);
    expect(row).toMatchObject({
      job_type: "ai-human-context",
      prompt_version: "test-finder-1",
      model: "claude-haiku-5-5",
      success: true,
      error_type: null,
      error_message: null,
      latency_ms: 2100,
      input_tokens: 1000,
      output_tokens: 60,
      total_tokens: 1060,
      metadata: { route: "gateway", recommendations_count: 3 },
    });
    expect(JSON.stringify(row)).not.toContain("answer text");
  });

  it("says how many tokens were thinking, when the service says", () => {
    const usage = {
      inputTokens: 5021,
      outputTokens: 1164,
      thinkingTokens: 790,
    };
    expect(aiCallRow(context, { ...answered, usage }).metadata).toMatchObject({
      thinking_tokens: 790,
    });
    expect("thinking_tokens" in aiCallRow(context, answered).metadata).toBe(
      false,
    );
  });

  it("records a failed call once, as the fallback the health check reads", () => {
    expect(
      aiCallRow(context, failed, { fallbackUsed: true, now }),
    ).toMatchObject({
      success: false,
      error_type: "ai_fallback_used",
      error_message: "The AI account is out of credits. HTTP 402.",
      metadata: {
        failure: "out_of_credits",
        http_status: 402,
        pause_until: at(600),
      },
    });
    expect(aiCallRow(context, failed, { now }).error_type).toBe(
      "ai_out_of_credits",
    );
  });

  it("adds no pause for a fault in one request", () => {
    const row = aiCallRow(
      context,
      { ...failed, failure: "refused", message: "x" },
      { fallbackUsed: true, now },
    );
    expect(row.metadata).not.toHaveProperty("pause_until");
  });

  it("marks a request that made no call as neither success nor failure", () => {
    expect(
      aiSkippedRow(context, "ai_paused", 12.4, "out_of_credits"),
    ).toMatchObject({
      success: null,
      model: null,
      error_type: "ai_paused",
      latency_ms: 12,
      metadata: { failure: "out_of_credits" },
    });
  });
});

describe("shared pause", () => {
  const pausing = (route: string, until: string) => ({
    success: false,
    metadata: { route, failure: "out_of_credits", pause_until: until },
  });
  const success = (route: string) => ({ success: true, metadata: { route } });

  it("holds until its time and only on its own route", () => {
    expect(pauseFromRows([pausing("gateway", at(60))], "gateway", now)).toEqual(
      {
        until: new Date(at(60)),
        failure: "out_of_credits",
      },
    );
    expect(
      pauseFromRows([pausing("gateway", at(-1))], "gateway", now),
    ).toBeNull();
    expect(
      pauseFromRows([pausing("gateway", at(60))], "anthropic", now),
    ).toBeNull();
  });

  it("ends as soon as any feature gets an answer on that route", () => {
    expect(
      pauseFromRows(
        [success("gateway"), pausing("gateway", at(60))],
        "gateway",
        now,
      ),
    ).toBeNull();
    // An answer on the other route says nothing about this one.
    expect(
      pauseFromRows(
        [success("anthropic"), pausing("gateway", at(60))],
        "gateway",
        now,
      ),
    ).not.toBeNull();
  });

  it("looks past failures that carry no pause and ignores odd rows", () => {
    expect(
      pauseFromRows(
        [
          {
            success: false,
            metadata: { route: "gateway", failure: "refused" },
          },
          null,
          { success: false, metadata: null },
          pausing("gateway", "not a date"),
          pausing("gateway", at(5)),
        ],
        "gateway",
        now,
      ),
    ).not.toBeNull();
    for (const rows of [null, undefined, {}, "x", []])
      expect(pauseFromRows(rows, "gateway", now)).toBeNull();
  });
});

describe("AI log storage", () => {
  const store = (fetchImpl: typeof fetch) => ({
    url: "https://db.test",
    serviceKey: "service-key",
    fetch: fetchImpl,
  });

  it("asks only for recent rows of calls that were made", async () => {
    const seen: string[] = [];
    const pause = await readAiPause(
      store((async (url: RequestInfo | URL) => {
        seen.push(decodeURIComponent(String(url)));
        return new Response(
          JSON.stringify([
            {
              success: false,
              metadata: {
                route: "gateway",
                failure: "timeout",
                pause_until: at(30),
              },
            },
          ]),
        );
      }) as typeof fetch),
      "gateway",
      now,
    );
    expect(pause?.failure).toBe("timeout");
    expect(seen[0]).toContain("success=not.is.null");
    expect(seen[0]).toContain(`created_at=gte.${at(-600)}`);
    expect(seen[0]).toContain("order=created_at.desc");
  });

  it("carries on without a pause when the log cannot be read", async () => {
    for (const answer of [
      () => Promise.reject(new TypeError("down")),
      () => Promise.resolve(new Response("no", { status: 500 })),
      () => Promise.resolve(new Response("<html>")),
    ])
      expect(
        await readAiPause(store(answer as typeof fetch), "gateway", now),
      ).toBeNull();
  });

  it("never throws when a row cannot be written", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await writeAiLog(
      store((() => Promise.reject(new TypeError("down"))) as typeof fetch),
      aiCallRow(context, answered),
    );
    expect(error).toHaveBeenCalledWith(
      "[ai-human-context] AI log write failed",
    );
    error.mockRestore();
  });

  it("stores each prompt version once and never overwrites one", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    let status = 500;
    const target = store((async (
      url: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      calls.push({ url: String(url), init });
      return new Response(null, { status });
    }) as typeof fetch);
    const prompt = {
      promptKey: "test-finder",
      version: "unit-1",
      jobType: "ai-human-context",
      content: "Pick a test.",
    };
    // A failed write is tried again by the next request.
    await registerPromptVersion(target, prompt);
    status = 201;
    await registerPromptVersion(target, prompt);
    await registerPromptVersion(target, prompt);
    expect(calls).toHaveLength(2);
    expect(calls[1]?.url).toContain("on_conflict=prompt_key,version");
    expect(new Headers(calls[1]?.init?.headers).get("prefer")).toContain(
      "resolution=ignore-duplicates",
    );
  });
});

describe("countAiCalls", () => {
  it("counts every request that made a call, finished or not", async () => {
    let asked = "";
    const store = {
      url: "https://db.example",
      serviceKey: "sb_secret_test",
      fetch: ((input) => {
        asked = String(input);
        return Promise.resolve(
          Response.json([], { headers: { "content-range": "0-0/57" } }),
        );
      }) as typeof fetch,
    };
    const count = await countAiCalls(store, "site-assistant", new Date(0));
    expect(count).toBe(57);
    const query = new URL(asked).searchParams;
    // A reply the visitor left has success null and a model: it was paid for.
    expect(query.get("model")).toBe("not.is.null");
    expect(query.has("success")).toBe(false);
  });
});
