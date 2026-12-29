import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assistantChatFetch,
  AssistantRefusedError,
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
