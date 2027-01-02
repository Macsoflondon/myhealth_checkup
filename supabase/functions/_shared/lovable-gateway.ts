// The one way a function asks a Gemini model a question, through the project's
// Lovable AI gateway: blood-test-analysis and translate. Every request has a
// time limit and a ceiling on tokens. A failure comes back as a word the
// caller turns into its own sentence. Nothing the service or the model said
// is in it, so none of that can reach a visitor.
//
// Claude has its own client, claude.ts.
//
// Imports nothing, so Deno and Vitest load it.

export const GATEWAY_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";

export type GatewayFailure =
  | "not_configured"
  | "rate_limited"
  | "out_of_credits"
  | "timeout"
  | "truncated"
  | "invalid_output"
  | "service_error";

export type GatewayResult =
  { ok: true; value: unknown } | { ok: false; failure: GatewayFailure };

export interface GatewayRequest {
  model: string;
  /** Constant instructions. Never put a visitor's or stored text here. */
  system: string;
  /** Everything the model must treat as data. */
  user: string;
  /** The answer's shape: the model must call a function with these fields. */
  schema: Record<string, unknown>;
  /** Thinking and answer together. */
  maxTokens: number;
  /** Covers the request and reading the body. */
  timeoutMs: number;
}

const ANSWER = "answer";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const first = (value: unknown): unknown =>
  Array.isArray(value) ? (value as unknown[])[0] : undefined;

/** Asks once and returns the answer's JSON, unchecked. Never throws. */
export async function askGateway(
  request: GatewayRequest,
  apiKey: string | undefined,
  fetchFn: typeof fetch = fetch,
): Promise<GatewayResult> {
  const fail = (failure: GatewayFailure): GatewayResult => ({
    ok: false,
    failure,
  });
  if (!apiKey) return fail("not_configured");
  const signal = AbortSignal.timeout(request.timeoutMs);
  let body: unknown;
  try {
    const response = await fetchFn(GATEWAY_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: request.model,
        max_tokens: request.maxTokens,
        messages: [
          { role: "system", content: request.system },
          { role: "user", content: request.user },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: ANSWER,
              description: "Return the answer in the required fields.",
              parameters: request.schema,
            },
          },
        ],
        tool_choice: { type: "function", function: { name: ANSWER } },
      }),
      signal,
    });
    if (!response.ok) {
      await response.body?.cancel();
      return fail(
        response.status === 429
          ? "rate_limited"
          : response.status === 402
            ? "out_of_credits"
            : "service_error",
      );
    }
    body = await response.json();
  } catch {
    // The caught error can quote the request, so it is not kept.
    return fail(signal.aborted ? "timeout" : "service_error");
  }
  const choice = isRecord(body) ? first(body["choices"]) : null;
  if (!isRecord(choice)) return fail("invalid_output");
  if (choice["finish_reason"] === "length") return fail("truncated");
  const message = choice["message"];
  const call = isRecord(message) ? first(message["tool_calls"]) : null;
  const called = isRecord(call) ? call["function"] : null;
  const args = isRecord(called) ? called["arguments"] : null;
  if (typeof args !== "string") return fail("invalid_output");
  try {
    return { ok: true, value: JSON.parse(args) as unknown };
  } catch {
    return fail("invalid_output");
  }
}
