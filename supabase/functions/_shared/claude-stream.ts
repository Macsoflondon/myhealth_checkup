// One streamed turn from Claude, for a chat reply that a visitor reads as it
// arrives and that can ask for a tool. claude.ts holds the routes, models and
// failure types.
//
// Events follow https://platform.claude.com/docs/en/build-with-claude/streaming
// (read 29/12/2026). A reply that asks for a tool goes back to Claude exactly
// as it came, thinking included, or the next request is refused.
//
// Uses only web APIs, so Deno, Node and Vitest load it.
import {
  ANTHROPIC_VERSION,
  classifyClaudeHttpError,
  describeClaudeFailure,
  isRecord,
  parseJson,
  plainModel,
  readUsage,
  requestIdOf,
  retryAfter,
  routedModel,
  type ClaudeAccess,
  type ClaudeDeps,
  type ClaudeEffort,
  type ClaudeError,
  type ClaudeFailure,
  type ClaudeModel,
  type ClaudeResult,
  type ClaudeUsage,
} from "./claude.ts";

export type ClaudeBlock = Record<string, unknown> & { type: string };

export interface ClaudeMessage {
  role: "user" | "assistant";
  content: string | readonly ClaudeBlock[];
}

export interface ClaudeTool {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

export interface ClaudeToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

export interface ClaudeTurn {
  /** Every block with something in it, as it came. A tool's answer follows it. */
  content: ClaudeBlock[];
  /** Empty when the reply is finished. */
  toolCalls: ClaudeToolCall[];
}

export interface ClaudeTurnRequest {
  model: ClaudeModel;
  /** Constant instructions. Never put visitor or catalogue text here. */
  system: string;
  messages: readonly ClaudeMessage[];
  tools: readonly ClaudeTool[];
  /** False makes Claude answer with what it has. */
  mayUseTools: boolean;
  effort: ClaudeEffort;
  /** Thinking and answer together. */
  maxTokens: number;
  /** Covers the whole turn, from sending it to its last word. */
  timeoutMs: number;
  /** Ends the turn when the visitor leaves. */
  signal: AbortSignal;
  /** Groups the turns of one reply in the gateway's log. */
  runId?: string | null;
}

/** A turn whose reply has started to arrive. */
export interface OpenClaudeTurn {
  ok: true;
  runId: string | null;
  /** Gives each piece of text, then the turn or why it did not finish. */
  read: () => AsyncGenerator<string, ClaudeResult<ClaudeTurn>, void>;
}

const RUN_ID_HEADER = "X-Lovable-AIG-Run-ID";

/** The JSON events of a reply. Throws when the connection breaks. */
async function* readEvents(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<Record<string, unknown>, void, void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += done
        ? `${decoder.decode()}\n\n`
        : decoder.decode(value, { stream: true });
      const events = buffer.split(/\r?\n\r?\n/);
      buffer = events.pop() ?? "";
      for (const event of events) {
        const data = event
          .split(/\r?\n/)
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trim())
          .join("\n");
        if (!data || data === "[DONE]") continue;
        const parsed = parseJson(data);
        if (!isRecord(parsed)) throw new Error("Unreadable event");
        yield parsed;
      }
      if (done) return;
    }
  } finally {
    reader.cancel().catch(() => undefined);
  }
}

const textOf = (value: unknown) => (typeof value === "string" ? value : "");

/** The tool calls a turn asks for, with each input parsed onto its block. */
function readToolCalls(
  blocks: readonly ClaudeBlock[],
  inputs: ReadonlyMap<ClaudeBlock, string>,
): ClaudeToolCall[] {
  return blocks.flatMap((block) => {
    if (block.type !== "tool_use") return [];
    const written = inputs.get(block);
    const input = written ? parseJson(written) : block["input"];
    block["input"] = isRecord(input) ? input : {};
    return [
      {
        id: textOf(block["id"]),
        name: textOf(block["name"]),
        input: block["input"] as Record<string, unknown>,
      },
    ];
  });
}

/**
 * Sends one turn and waits for its reply to start. A refused or failed request
 * comes back as a value before anything is shown to the visitor. Never throws.
 */
export async function openClaudeTurn(
  request: ClaudeTurnRequest,
  access: ClaudeAccess | null,
  deps: Pick<ClaudeDeps, "fetch" | "now"> = {},
): Promise<OpenClaudeTurn | ClaudeError> {
  const now = deps.now ?? Date.now;
  const started = now();
  let model: string = request.model;
  let usage: ClaudeUsage | null = null;
  let requestId: string | null = null;
  const facts = () => ({
    model,
    usage,
    requestId,
    route: access?.route ?? null,
    latencyMs: Math.round(now() - started),
    attempts: access ? 1 : 0,
  });
  const fail = (
    failure: ClaudeFailure,
    note = "",
    http: { status: number; retryAfterSeconds: number | null } | null = null,
  ): ClaudeError => ({
    ok: false,
    failure,
    message: [describeClaudeFailure(failure), note].filter(Boolean).join(" "),
    httpStatus: http?.status ?? null,
    retryAfterSeconds: http?.retryAfterSeconds ?? null,
    ...facts(),
  });
  if (!access) return fail("not_configured");

  const controller = new AbortController();
  const stop = () => controller.abort();
  const timer = setTimeout(stop, request.timeoutMs);
  request.signal.addEventListener("abort", stop, { once: true });
  if (request.signal.aborted) stop();
  const close = () => {
    clearTimeout(timer);
    request.signal.removeEventListener("abort", stop);
  };
  // The caught error can quote the address or the request, so it is not kept.
  const interrupted = () =>
    fail(
      request.signal.aborted
        ? "cancelled"
        : controller.signal.aborted
          ? "timeout"
          : "network",
    );

  let response: Response;
  try {
    response = await (deps.fetch ?? fetch)(`${access.baseUrl}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${access.apiKey}`,
        "anthropic-version": ANTHROPIC_VERSION,
        "Content-Type": "application/json",
        ...(request.runId ? { [RUN_ID_HEADER]: request.runId } : {}),
      },
      body: JSON.stringify({
        model: routedModel(access.route, request.model),
        max_tokens: request.maxTokens,
        stream: true,
        system: request.system,
        messages: request.messages,
        tools: request.tools,
        tool_choice: { type: request.mayUseTools ? "auto" : "none" },
        output_config: { effort: request.effort },
      }),
      signal: controller.signal,
    });
    requestId = requestIdOf(response.headers);
    if (!response.ok) {
      const { status, headers } = response;
      const body = parseJson(await response.text());
      close();
      return fail(classifyClaudeHttpError(status, body), `HTTP ${status}.`, {
        status,
        retryAfterSeconds: retryAfter(headers),
      });
    }
  } catch {
    close();
    return interrupted();
  }
  const { body } = response;
  if (!body) {
    close();
    return fail("service_error", "It sent no reply.");
  }

  async function* read(
    stream: ReadableStream<Uint8Array>,
  ): AsyncGenerator<string, ClaudeResult<ClaudeTurn>, void> {
    const blocks: ClaudeBlock[] = [];
    const inputs = new Map<ClaudeBlock, string>();
    let stopReason = "";
    let category = "";
    let finished = false;
    try {
      for await (const event of readEvents(stream)) {
        if (event["type"] === "message_stop") {
          finished = true;
          break;
        }
        if (event["type"] === "error")
          return fail(classifyClaudeHttpError(500, event));
        if (event["type"] === "message_start" && isRecord(event["message"])) {
          model = plainModel(event["message"]["model"]) ?? model;
          usage = readUsage(event["message"]["usage"]);
        }
        if (event["type"] === "message_delta") {
          const delta = isRecord(event["delta"]) ? event["delta"] : {};
          stopReason = textOf(delta["stop_reason"]);
          if (isRecord(delta["stop_details"]))
            category = textOf(delta["stop_details"]["category"]);
          // Counts in this event are running totals.
          const total = readUsage(event["usage"]);
          if (total)
            usage = {
              inputTokens: total.inputTokens || (usage?.inputTokens ?? 0),
              outputTokens: total.outputTokens,
              ...(total.thinkingTokens === undefined
                ? {}
                : { thinkingTokens: total.thinkingTokens }),
            };
        }
        const index = event["index"];
        if (typeof index !== "number") continue;
        const begun = event["content_block"];
        if (event["type"] === "content_block_start" && isRecord(begun)) {
          blocks[index] = { ...begun, type: textOf(begun["type"]) };
          if (begun["type"] === "text" && textOf(begun["text"]))
            yield textOf(begun["text"]);
        }
        const block = blocks[index];
        const delta = event["delta"];
        if (
          event["type"] !== "content_block_delta" ||
          !block ||
          !isRecord(delta)
        )
          continue;
        if (delta["type"] === "text_delta") {
          const text = textOf(delta["text"]);
          block["text"] = textOf(block["text"]) + text;
          if (text) yield text;
        } else if (delta["type"] === "thinking_delta")
          block["thinking"] =
            textOf(block["thinking"]) + textOf(delta["thinking"]);
        else if (delta["type"] === "signature_delta")
          block["signature"] = delta["signature"];
        else if (delta["type"] === "input_json_delta")
          inputs.set(
            block,
            (inputs.get(block) ?? "") + textOf(delta["partial_json"]),
          );
      }
    } catch {
      return interrupted();
    } finally {
      if (!finished) controller.abort();
      close();
    }

    if (!finished) return fail("network", "The reply stopped early.");
    if (stopReason === "refusal")
      return fail(
        "refused",
        /^\w{1,40}$/.test(category) ? `Category: ${category}.` : "",
      );
    if (
      stopReason === "max_tokens" ||
      stopReason === "model_context_window_exceeded"
    )
      return fail("truncated");
    // Claude can open a text block and write nothing in it. The API refuses
    // such a block when it comes back in the next request.
    const content = blocks.filter(
      (block) =>
        Boolean(block) &&
        !(block.type === "text" && textOf(block["text"]).trim() === ""),
    );
    const toolCalls =
      stopReason === "tool_use" ? readToolCalls(content, inputs) : [];
    if (stopReason !== "end_turn" && toolCalls.length === 0)
      return fail(
        "invalid_output",
        `Stop reason: ${/^\w{1,40}$/.test(stopReason) ? stopReason : "missing"}.`,
      );
    return { ok: true, value: { content, toolCalls }, ...facts() };
  }

  return {
    ok: true,
    runId: response.headers.get(RUN_ID_HEADER),
    read: () => read(body),
  };
}
