// Claude client for the edge functions, plus the routes, model names and
// failure types the site server shares with them.
//
// One request, one checked JSON answer. The call goes through the project's
// Lovable AI gateway key, or straight to Anthropic when the owner sets
// ANTHROPIC_API_KEY. Every failure comes back as a typed value with a plain
// sentence that never holds a prompt, visitor text or a key, so callers can
// log it and choose their own fallback.
//
// Parameters follow https://platform.claude.com/docs/en/api/messages (read
// 29/12/2026). Claude Haiku 5.5 and Sonnet 5.6 reject temperature, top_p,
// top_k and prefilled answers, and thinking counts towards max_tokens.
//
// claude-stream.ts is the other half: replies that arrive as they are written.
//
// Imports nothing and uses only web APIs, so Deno, Node and Vitest load it.

export const CLAUDE_HAIKU = "claude-haiku-5-5";
export const CLAUDE_SONNET = "claude-sonnet-5-6";
export type ClaudeModel = typeof CLAUDE_HAIKU | typeof CLAUDE_SONNET;

/** xhigh and max exist too, but nothing here needs their cost or delay. */
export type ClaudeEffort = "low" | "medium" | "high";

/** The Lovable gateway was checked with this version on 28/12/2026. */
export const ANTHROPIC_VERSION = "2023-06-01";

export type ClaudeRoute = "gateway" | "anthropic";

const ROUTES: Record<ClaudeRoute, { baseUrl: string; modelPrefix: string }> = {
  gateway: {
    baseUrl: "https://ai.gateway.lovable.dev/v1",
    modelPrefix: "anthropic/",
  },
  anthropic: { baseUrl: "https://api.anthropic.com/v1", modelPrefix: "" },
};

export interface ClaudeAccess {
  route: ClaudeRoute;
  baseUrl: string;
  apiKey: string;
}

/**
 * For a tool that sends a visitor's words: the Lovable gateway and nothing else.
 * The box a visitor ticks, and the privacy page, say the words go to Claude
 * "through Lovable", so no secret may send them another way. To change the
 * route, change those words first.
 */
export function visitorClaudeAccess(
  readEnv: (name: string) => string | undefined,
): ClaudeAccess | null {
  const key = readEnv("LOVABLE_API_KEY")?.trim();
  return key ? claudeAccess("gateway", key) : null;
}

/**
 * For an admin's tool, which holds no visitor's words: the owner's own
 * Anthropic key when set, otherwise the project's gateway key.
 */
export function resolveClaudeAccess(
  readEnv: (name: string) => string | undefined,
): ClaudeAccess | null {
  const own = readEnv("ANTHROPIC_API_KEY")?.trim();
  if (own) return claudeAccess("anthropic", own);
  return visitorClaudeAccess(readEnv);
}

export function claudeAccess(route: ClaudeRoute, apiKey: string): ClaudeAccess {
  return { route, baseUrl: ROUTES[route].baseUrl, apiKey };
}

/** The model name as a route expects it, such as "anthropic/claude-haiku-5-5". */
export function routedModel(route: ClaudeRoute, model: ClaudeModel): string {
  return `${ROUTES[route].modelPrefix}${model}`;
}

/** A model name from a reply without the gateway's prefix. */
export function plainModel(model: unknown): string | null {
  return typeof model === "string" && model !== ""
    ? model.replace(/^anthropic\//, "")
    : null;
}

export type ClaudeFailure =
  | "not_configured"
  | "out_of_credits"
  | "rate_limited"
  | "overloaded"
  | "access_denied"
  | "bad_request"
  | "refused"
  | "truncated"
  | "invalid_output"
  | "timeout"
  | "network"
  | "service_error"
  /** The visitor left before the reply was finished. Not a fault. */
  | "cancelled";

const FAILURE_TEXT: Record<ClaudeFailure, string> = {
  not_configured: "No AI key is set for this function.",
  out_of_credits: "The AI account is out of credits.",
  rate_limited: "The AI service is receiving too many requests.",
  overloaded: "The AI service is busy.",
  access_denied: "The AI service refused the key.",
  bad_request: "The AI service rejected the request.",
  refused: "The model declined this request.",
  truncated: "The reply was cut off before it finished.",
  invalid_output: "The reply was not in the expected format.",
  timeout: "The AI service took too long to answer.",
  network: "The AI service could not be reached.",
  service_error: "The AI service returned an error.",
  cancelled: "The visitor closed the request before the reply was finished.",
};

export const isClaudeFailure = (value: unknown): value is ClaudeFailure =>
  typeof value === "string" && Object.hasOwn(FAILURE_TEXT, value);

/** A plain sentence for admins and logs. */
export function describeClaudeFailure(failure: ClaudeFailure): string {
  return FAILURE_TEXT[failure];
}

/** What an admin can do about it. The account that pays depends on the route. */
export function claudeNextStep(
  failure: ClaudeFailure,
  route: ClaudeRoute | null,
): string {
  switch (failure) {
    case "not_configured":
      return "Add LOVABLE_API_KEY in Supabase, Edge Functions, Secrets. ANTHROPIC_API_KEY serves the admin tools alone.";
    case "out_of_credits":
      return route === "anthropic"
        ? "Add credits in the Claude Console, under Billing."
        : "Add credits in Lovable, under Workspace settings, Plans & credit usage.";
    case "access_denied":
      return "Check the AI key in Supabase, Edge Functions, Secrets.";
    default:
      return "Try again in a minute.";
  }
}

/**
 * How long other callers should skip the AI after this failure, in seconds.
 * 0 means the failure was about this request only.
 */
export function claudePauseSeconds(
  failure: ClaudeFailure,
  retryAfterSeconds: number | null = null,
): number {
  switch (failure) {
    case "out_of_credits":
    case "access_denied":
      return 600;
    case "rate_limited":
      return Math.min(600, Math.max(30, retryAfterSeconds ?? 60));
    case "overloaded":
    case "timeout":
    case "network":
    case "service_error":
      return 60;
    default:
      return 0;
  }
}

export interface ClaudeUsage {
  /** Every input token, cached or not. */
  inputTokens: number;
  /** Includes thinking. */
  outputTokens: number;
  /** The part of outputTokens spent thinking, when the service says. */
  thinkingTokens?: number;
}

interface ClaudeOutcome {
  /** Null when no request was sent. */
  route: ClaudeRoute | null;
  latencyMs: number;
  attempts: number;
  /** The service's reference for the last request, for support questions. */
  requestId: string | null;
}

export interface ClaudeSuccess<T> extends ClaudeOutcome {
  ok: true;
  value: T;
  /** The model that answered. */
  model: string;
  usage: ClaudeUsage | null;
}

export interface ClaudeError extends ClaudeOutcome {
  ok: false;
  failure: ClaudeFailure;
  /** Safe to log and to show an admin. Never holds prompts or keys. */
  message: string;
  httpStatus: number | null;
  /** The model that was asked, or the one that answered badly. */
  model: string;
  usage: ClaudeUsage | null;
  retryAfterSeconds: number | null;
}

export type ClaudeResult<T> = ClaudeSuccess<T> | ClaudeError;

export interface ClaudeJsonRequest<T> {
  model: ClaudeModel;
  /** Constant instructions. Never put visitor or catalogue text here. */
  system: string;
  /** Everything the model must treat as data. */
  user: string;
  /** A constant JSON schema: a new schema costs compile time on each change. */
  schema: Record<string, unknown>;
  effort: ClaudeEffort;
  /**
   * "off" asks Claude Haiku 5.5 to answer with no reasoning first. Only for a
   * short task that was measured too slow at low effort and whose answer the
   * caller checks. Claude Sonnet 5.6 always thinks, so it is never sent there.
   */
  thinking?: "off";
  /** Thinking and answer together. */
  maxTokens: number;
  /** Covers both attempts and reading the body. */
  timeoutMs: number;
  /** The checked value, or null when the answer cannot be used. */
  parse: (value: unknown) => T | null;
}

export interface ClaudeDeps {
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

/** A second attempt needs at least this long to be worth making. */
const MIN_RETRY_MS = 2_500;
const RETRY_WAIT_MS = 400;
const MAX_DETAIL = 200;

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function count(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : 0;
}

export function readUsage(value: unknown): ClaudeUsage | null {
  if (!isRecord(value)) return null;
  const details = value["output_tokens_details"];
  return {
    inputTokens:
      count(value["input_tokens"]) +
      count(value["cache_creation_input_tokens"]) +
      count(value["cache_read_input_tokens"]),
    outputTokens: count(value["output_tokens"]),
    ...(isRecord(details) && typeof details["thinking_tokens"] === "number"
      ? { thinkingTokens: count(details["thinking_tokens"]) }
      : {}),
  };
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** Which failure an HTTP error status and its body describe. */
export function classifyClaudeHttpError(
  status: number,
  body: unknown,
): ClaudeFailure {
  const error =
    isRecord(body) && isRecord(body["error"]) ? body["error"] : null;
  const type = typeof error?.["type"] === "string" ? error["type"] : "";
  const details = isRecord(error?.["details"]) ? error["details"] : null;
  const code =
    typeof details?.["error_code"] === "string" ? details["error_code"] : "";
  const message =
    typeof error?.["message"] === "string" ? error["message"] : "";

  // A spent account answers 402, a 400 at a spend limit the owner set, or a
  // 429 that keeps failing until access resumes.
  if (
    status === 402 ||
    type === "billing_error" ||
    code.endsWith("_spend_limit_reached") ||
    (status === 400 && /credit balance|spend limit|usage limits/i.test(message))
  )
    return "out_of_credits";
  if (status === 401 || status === 403) return "access_denied";
  if (status === 429) return "rate_limited";
  if (status === 529 || status === 503 || type === "overloaded_error")
    return "overloaded";
  if (status >= 500 || status === 408) return "service_error";
  return "bad_request";
}

/**
 * The service's own words for a rejected request, which name the parameter at
 * fault. Withheld when they repeat any of the data the caller sent.
 */
function safeDetail(message: string, user: string, apiKey: string): string {
  const text = message.replace(/\s+/g, " ").trim().slice(0, MAX_DETAIL);
  if (!text || text.includes(apiKey)) return "";
  const haystack = user.replace(/\s+/g, " ").toLowerCase();
  const probe = text.toLowerCase();
  const RUN = 16;
  for (let i = 0; i + RUN <= probe.length; i++) {
    if (haystack.includes(probe.slice(i, i + RUN))) return "";
  }
  return text;
}

export function retryAfter(headers: Headers): number | null {
  const seconds = Number(headers.get("retry-after") ?? "");
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : null;
}

export function requestIdOf(headers: Headers): string | null {
  const id =
    headers.get("request-id") ?? headers.get("x-lovable-aig-run-id") ?? "";
  return /^[\w:.-]{1,100}$/.test(id) ? id : null;
}

interface Attempt<T> {
  result: ClaudeResult<T>;
  /** Milliseconds to wait before another try, or null when one cannot help. */
  retryIn: number | null;
}

/** The answer's JSON: the last text block of a finished reply. */
function readAnswer<T>(
  body: Record<string, unknown>,
  parse: (value: unknown) => T | null,
): { value: T } | { failure: ClaudeFailure; note: string } {
  const stop = body["stop_reason"];
  if (stop === "refusal") {
    const details = isRecord(body["stop_details"]) ? body["stop_details"] : {};
    const category = details["category"];
    return {
      failure: "refused",
      note:
        typeof category === "string" && /^\w{1,40}$/.test(category)
          ? `Category: ${category}.`
          : "",
    };
  }
  if (stop === "max_tokens" || stop === "model_context_window_exceeded")
    return { failure: "truncated", note: "" };
  if (stop !== "end_turn") {
    const name =
      typeof stop === "string" && /^\w{1,40}$/.test(stop) ? stop : "missing";
    return { failure: "invalid_output", note: `Stop reason: ${name}.` };
  }
  const blocks = Array.isArray(body["content"]) ? body["content"] : [];
  const texts = blocks.flatMap((block: unknown) =>
    isRecord(block) &&
    block["type"] === "text" &&
    typeof block["text"] === "string"
      ? [block["text"]]
      : [],
  );
  const parsed = parseJson(texts[texts.length - 1] ?? "");
  if (parsed === undefined)
    return { failure: "invalid_output", note: "It was not valid JSON." };
  const value = parse(parsed);
  return value === null
    ? { failure: "invalid_output", note: "It did not pass the checks." }
    : { value };
}

/**
 * Asks Claude for one JSON answer inside a hard time limit. Tries again at
 * most once, only for a fault that a second try can clear and only when
 * enough of the limit is left. Never throws.
 */
export async function askClaudeForJson<T>(
  request: ClaudeJsonRequest<T>,
  access: ClaudeAccess | null,
  deps: ClaudeDeps = {},
): Promise<ClaudeResult<T>> {
  const now = deps.now ?? Date.now;
  const started = now();
  const fail = (
    failure: ClaudeFailure,
    extra: Partial<ClaudeError> & { note?: string } = {},
  ): ClaudeError => {
    const { note, ...rest } = extra;
    return {
      ok: false,
      failure,
      message: [FAILURE_TEXT[failure], note].filter(Boolean).join(" "),
      httpStatus: null,
      model: request.model,
      usage: null,
      retryAfterSeconds: null,
      route: access?.route ?? null,
      latencyMs: Math.round(now() - started),
      attempts: 0,
      requestId: null,
      ...rest,
    };
  };
  if (!access) return fail("not_configured");

  const send = deps.fetch ?? fetch;
  const sleep =
    deps.sleep ?? ((ms: number) => new Promise((done) => setTimeout(done, ms)));
  const deadline = started + request.timeoutMs;
  const payload = JSON.stringify({
    model: routedModel(access.route, request.model),
    max_tokens: request.maxTokens,
    ...(request.thinking === "off" && request.model === CLAUDE_HAIKU
      ? { thinking: { type: "disabled" } }
      : {}),
    system: request.system,
    messages: [{ role: "user", content: request.user }],
    output_config: {
      effort: request.effort,
      format: { type: "json_schema", schema: request.schema },
    },
  });

  const attempt = async (n: number): Promise<Attempt<T>> => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      Math.max(0, deadline - now()),
    );
    try {
      const response = await send(`${access.baseUrl}/messages`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${access.apiKey}`,
          "anthropic-version": ANTHROPIC_VERSION,
          "Content-Type": "application/json",
        },
        body: payload,
        signal: controller.signal,
      });
      const body = parseJson(await response.text());
      const requestId = requestIdOf(response.headers);
      const common = { attempts: n, requestId, httpStatus: response.status };

      if (!response.ok) {
        const failure = classifyClaudeHttpError(response.status, body);
        const wait = retryAfter(response.headers);
        const error =
          isRecord(body) && isRecord(body["error"]) ? body["error"] : {};
        const own =
          failure === "bad_request" && typeof error["message"] === "string"
            ? safeDetail(error["message"], request.user, access.apiKey)
            : "";
        const mayRetry =
          response.headers.get("x-should-retry") !== "false" &&
          (failure === "overloaded" ||
            failure === "service_error" ||
            // Without a stated wait a 429 can be a spent account.
            (failure === "rate_limited" && wait !== null));
        return {
          result: fail(failure, {
            ...common,
            retryAfterSeconds: wait,
            note: [`HTTP ${response.status}.`, own].filter(Boolean).join(" "),
          }),
          retryIn: mayRetry
            ? Math.max(RETRY_WAIT_MS, (wait ?? 0) * 1000)
            : null,
        };
      }
      if (!isRecord(body))
        return {
          result: fail("service_error", {
            ...common,
            note: "It did not send JSON.",
          }),
          retryIn: RETRY_WAIT_MS,
        };

      const model = plainModel(body["model"]) ?? request.model;
      const usage = readUsage(body["usage"]);
      const answer = readAnswer(body, request.parse);
      if ("failure" in answer)
        return {
          result: fail(answer.failure, {
            ...common,
            model,
            usage,
            note: answer.note,
          }),
          // The same request usually gets the same refusal or cut-off reply.
          retryIn: answer.failure === "invalid_output" ? 0 : null,
        };
      return {
        result: {
          ok: true,
          value: answer.value,
          model,
          usage,
          route: access.route,
          latencyMs: Math.round(now() - started),
          attempts: n,
          requestId,
        },
        retryIn: null,
      };
    } catch {
      // The caught error can quote the address or the request, so it is not kept.
      return controller.signal.aborted
        ? { result: fail("timeout", { attempts: n }), retryIn: null }
        : {
            result: fail("network", { attempts: n }),
            retryIn: RETRY_WAIT_MS,
          };
    } finally {
      clearTimeout(timer);
    }
  };

  const first = await attempt(1);
  if (first.result.ok || first.retryIn === null) return first.result;
  // The second try gets at least as long as the first one needed.
  const needed = Math.max(MIN_RETRY_MS, now() - started);
  if (deadline - now() - first.retryIn < needed) return first.result;
  if (first.retryIn > 0) await sleep(first.retryIn);
  const second = (await attempt(2)).result;
  // Both replies were paid for.
  return first.result.usage
    ? {
        ...second,
        usage: {
          inputTokens:
            first.result.usage.inputTokens + (second.usage?.inputTokens ?? 0),
          outputTokens:
            first.result.usage.outputTokens + (second.usage?.outputTokens ?? 0),
          ...(first.result.usage.thinkingTokens === undefined &&
          second.usage?.thinkingTokens === undefined
            ? {}
            : {
                thinkingTokens:
                  (first.result.usage.thinkingTokens ?? 0) +
                  (second.usage?.thinkingTokens ?? 0),
              }),
        },
      }
    : second;
}
