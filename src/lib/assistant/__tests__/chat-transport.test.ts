import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assistantChatFetch,
  AssistantRefusedError,
  assistantTransport,
  ChatHistoryRejectedError,
} from "../chat-transport";

describe("assistant rejection transport", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("signals a restart for rejected history HTTP 400", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: "Invalid request." }), {
          status: 400,
          headers: { "X-Chat-Restart": "true" },
        }),
      ),
    );
    await expect(
      assistantChatFetch("/api/public/assistant"),
    ).rejects.toBeInstanceOf(ChatHistoryRejectedError);
  });

  it("preserves successful HTTP 200 responses", async () => {
    const response = new Response("ok", { status: 200 });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    expect(await assistantChatFetch("/api/public/assistant")).toBe(response);
  });

  it("does not reset history for unrelated request errors", async () => {
    const response = new Response("Invalid request.", { status: 400 });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    expect(await assistantChatFetch("/api/public/assistant")).toBe(response);
  });

  it("carries the server's own sentence when it turns a request down", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ error: "Please wait a minute." }, { status: 429 }),
        ),
    );
    const refused = assistantChatFetch("/api/public/assistant");
    await expect(refused).rejects.toBeInstanceOf(AssistantRefusedError);
    await expect(refused).rejects.toThrow("Please wait a minute.");
  });
});

describe("what the page sends", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("leaves out what the searches found, so a long chat still fits", async () => {
    const sent = vi
      .fn<(url: string, init: RequestInit) => Promise<Response>>()
      .mockResolvedValue(new Response("data: [DONE]\n\n"));
    vi.stubGlobal("fetch", sent);
    const found = { tests: [{ biomarkers: Array(600).fill("Ferritin") }] };
    const messages = Array.from({ length: 31 }, (_, n) =>
      n % 2 === 0
        ? {
            id: `u${n}`,
            role: "user" as const,
            parts: [{ type: "text" as const, text: `Question ${n}` }],
          }
        : {
            id: `a${n}`,
            role: "assistant" as const,
            metadata: { historyProof: { issuedAt: n } },
            parts: [
              { type: "text" as const, text: "I will look." },
              {
                type: "tool-search_tests" as const,
                toolCallId: "t",
                state: "output-available" as const,
                input: {},
                output: found,
              },
              { type: "text" as const, text: "Here is one." },
            ],
          },
    );
    expect(JSON.stringify(messages).length).toBeGreaterThan(64 * 1024);
    await assistantTransport().sendMessages({
      trigger: "submit-message",
      chatId: "c",
      messageId: undefined,
      messages,
      abortSignal: undefined,
    });
    const body = String(sent.mock.calls[0]?.[1].body);
    expect(body.length).toBeLessThan(8 * 1024);
    const { messages: history } = JSON.parse(body) as {
      messages: { id: string }[];
    };
    expect(history).toHaveLength(20);
    // The signed texts, in order, with the proof beside them.
    expect(history.at(-2)).toEqual({
      id: "a29",
      role: "assistant",
      metadata: { historyProof: { issuedAt: 29 } },
      parts: [
        { type: "text", text: "I will look." },
        { type: "text", text: "Here is one." },
      ],
    });
    expect(history.at(-1)).toMatchObject({ id: "u30", role: "user" });
  });
});
