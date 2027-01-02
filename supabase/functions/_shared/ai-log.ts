// One row in public.ai_operation_logs for each request that wanted Claude, the
// shared pause those rows carry, and the register of prompt versions.
//
// success is true when Claude answered and the answer was used, false when a
// call failed or the count of paid calls could not be read, and null when there
// is nothing to judge: no call was made (paused, or over the site's own daily
// ceiling) or the visitor left first. A failed call names its cause in metadata.failure and, when
// the fault would hit the next caller too, holds metadata.pause_until: every
// instance reads that before it calls the AI, so one visitor waits for an
// empty account and the next does not.
//
// A row holds the feature, model, prompt version, tokens, timing and cause. It
// never holds a prompt, a visitor's words, an answer or a key.
//
// Uses only web APIs, so Deno, Node and Vitest load it. Reads and writes go
// through the REST API like invocation-log.ts.
import {
  claudePauseSeconds,
  isClaudeFailure,
  type ClaudeFailure,
  type ClaudeResult,
  type ClaudeRoute,
  type ClaudeUsage,
} from "./claude.ts";
import { restHeaders } from "./rest-headers.ts";

/** The visitor got the keyword result. The health check reads this value. */
export const AI_FALLBACK_USED = "ai_fallback_used";
/** No call was made: an earlier failure paused the AI for a short while. */
export const AI_PAUSED = "ai_paused";
/** No call was made: the site's own ceiling on paid calls was reached. */
export const AI_CEILING_REACHED = "global_daily_limit_reached";
/** No call was made: the count of paid calls could not be read. */
export const AI_CEILING_UNREAD = "global_daily_limit_unread";
export type AiSkipReason =
  typeof AI_PAUSED | typeof AI_CEILING_REACHED | typeof AI_CEILING_UNREAD;

const SKIP_TEXT: Record<AiSkipReason, string> = {
  [AI_PAUSED]:
    "No AI call was made: an earlier call failed and the pause had not ended.",
  [AI_CEILING_REACHED]:
    "No AI call was made: the daily ceiling on paid calls was reached.",
  [AI_CEILING_UNREAD]:
    "No AI call was made: the count of today's paid calls could not be read.",
};

type Metadata = Record<string, string | number | boolean | null>;

export interface AiLogRow {
  job_type: string;
  prompt_version: string;
  model: string | null;
  success: boolean | null;
  error_type: string | null;
  error_message: string | null;
  latency_ms: number;
  input_tokens: number | null;
  output_tokens: number | null;
  total_tokens: number | null;
  user_id: string | null;
  metadata: Metadata;
}

export interface AiLogContext {
  jobType: string;
  promptVersion: string;
  userId?: string | null;
  /** Extra facts such as a count. Never text from a visitor or an answer. */
  metadata?: Metadata;
}

const tokens = (usage: ClaudeUsage | null) => ({
  input_tokens: usage?.inputTokens ?? null,
  output_tokens: usage?.outputTokens ?? null,
  total_tokens: usage ? usage.inputTokens + usage.outputTokens : null,
});

/** The row for one call to Claude, answered or failed. */
export function aiCallRow(
  context: AiLogContext,
  result: ClaudeResult<unknown>,
  options: { fallbackUsed?: boolean; now?: number } = {},
): AiLogRow {
  const base = {
    job_type: context.jobType,
    prompt_version: context.promptVersion,
    model: result.model,
    latency_ms: result.latencyMs,
    user_id: context.userId ?? null,
    ...tokens(result.usage),
  };
  const facts: Metadata = {
    ...context.metadata,
    route: result.route,
    attempts: result.attempts,
    request_id: result.requestId,
    // Thinking is paid for and takes time, so each row says how much there was.
    ...(result.usage?.thinkingTokens === undefined
      ? {}
      : { thinking_tokens: result.usage.thinkingTokens }),
  };
  if (result.ok)
    return {
      ...base,
      success: true,
      error_type: null,
      error_message: null,
      metadata: facts,
    };
  const pause = claudePauseSeconds(result.failure, result.retryAfterSeconds);
  return {
    ...base,
    success: result.failure === "cancelled" ? null : false,
    error_type: options.fallbackUsed
      ? AI_FALLBACK_USED
      : `ai_${result.failure}`,
    error_message: result.message,
    metadata: {
      ...facts,
      failure: result.failure,
      http_status: result.httpStatus,
      ...(pause > 0
        ? {
            pause_until: new Date(
              (options.now ?? Date.now()) + pause * 1000,
            ).toISOString(),
          }
        : {}),
    },
  };
}

/** The row for a request that was answered without calling Claude. */
export function aiSkippedRow(
  context: AiLogContext,
  reason: AiSkipReason,
  latencyMs: number,
  cause: ClaudeFailure | null = null,
): AiLogRow {
  return {
    job_type: context.jobType,
    prompt_version: context.promptVersion,
    model: null,
    // A counter that cannot be read is a fault, and keeps the AI off until it
    // is mended. A pause or a full day is the limit doing its job.
    success: reason === AI_CEILING_UNREAD ? false : null,
    error_type: reason,
    error_message: SKIP_TEXT[reason],
    latency_ms: Math.max(0, Math.round(latencyMs)),
    ...tokens(null),
    user_id: context.userId ?? null,
    metadata: { ...context.metadata, ...(cause ? { failure: cause } : {}) },
  };
}

export interface AiPause {
  until: Date;
  failure: ClaudeFailure | null;
}

/** A pause can last ten minutes, so older rows cannot hold a live one. */
const PAUSE_LOOKBACK_MS = 10 * 60 * 1000;

/**
 * The pause in force on a route, from its recent rows, newest first. A later
 * answer ends the pause early, whichever feature got it.
 */
export function pauseFromRows(
  rows: unknown,
  route: ClaudeRoute,
  now: number,
): AiPause | null {
  if (!Array.isArray(rows)) return null;
  for (const row of rows as unknown[]) {
    if (typeof row !== "object" || row === null) continue;
    const { success, metadata } = row as Record<string, unknown>;
    if (typeof metadata !== "object" || metadata === null) continue;
    const facts = metadata as Record<string, unknown>;
    if (facts["route"] !== route) continue;
    if (success === true) return null;
    const until = Date.parse(String(facts["pause_until"] ?? ""));
    if (Number.isFinite(until) && until > now)
      return {
        until: new Date(until),
        failure: isClaudeFailure(facts["failure"]) ? facts["failure"] : null,
      };
  }
  return null;
}

export interface AiLogStore {
  url: string;
  serviceKey: string;
  fetch?: typeof fetch;
}

const REST_TIMEOUT_MS = 3_000;

async function rest(
  store: AiLogStore,
  path: string,
  init: { method: string; body?: string; prefer?: string },
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REST_TIMEOUT_MS);
  try {
    return await (store.fetch ?? fetch)(`${store.url}/rest/v1/${path}`, {
      method: init.method,
      headers: {
        ...restHeaders(store.serviceKey),
        "Content-Type": "application/json",
        ...(init.prefer ? { Prefer: init.prefer } : {}),
      },
      body: init.body,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/** The pause in force on a route. A failed read means no pause. */
export async function readAiPause(
  store: AiLogStore,
  route: ClaudeRoute,
  now = Date.now(),
): Promise<AiPause | null> {
  const query = new URLSearchParams({
    select: "success,metadata",
    success: "not.is.null",
    created_at: `gte.${new Date(now - PAUSE_LOOKBACK_MS).toISOString()}`,
    order: "created_at.desc",
    limit: "20",
  });
  try {
    const response = await rest(store, `ai_operation_logs?${query}`, {
      method: "GET",
    });
    if (!response.ok) {
      await response.body?.cancel();
      return null;
    }
    return pauseFromRows((await response.json()) as unknown, route, now);
  } catch {
    return null;
  }
}

/**
 * How many calls a feature made since a time, for its own daily limit. A reply
 * the visitor left unfinished counts, because it was paid for. A row with no
 * model is a request that made no call. Null when the count could not be read.
 */
export async function countAiCalls(
  store: AiLogStore,
  jobType: string,
  since: Date,
): Promise<number | null> {
  const query = new URLSearchParams({
    select: "id",
    job_type: `eq.${jobType}`,
    model: "not.is.null",
    created_at: `gte.${since.toISOString()}`,
    limit: "1",
  });
  try {
    const response = await rest(store, `ai_operation_logs?${query}`, {
      method: "GET",
      prefer: "count=exact",
    });
    await response.body?.cancel();
    // "0-0/57", or "*/0" when there are none.
    const total = response.headers.get("content-range")?.split("/")[1];
    return response.ok && total && /^\d+$/.test(total) ? Number(total) : null;
  } catch {
    return null;
  }
}

/** Writes one row. Logging never fails the caller. */
export async function writeAiLog(
  store: AiLogStore,
  row: AiLogRow,
): Promise<void> {
  try {
    const response = await rest(store, "ai_operation_logs", {
      method: "POST",
      body: JSON.stringify(row),
      prefer: "return=minimal",
    });
    await response.body?.cancel();
    if (!response.ok)
      console.error(
        `[${row.job_type}] AI log write failed: ${response.status}`,
      );
  } catch {
    console.error(`[${row.job_type}] AI log write failed`);
  }
}

export interface PromptVersion {
  promptKey: string;
  version: string;
  jobType: string;
  content: string;
}

const registered = new Set<string>();

/**
 * Keeps the text behind each prompt version in public.ai_prompt_versions, so a
 * logged version can be read back. Written once for each running instance; a
 * version already stored is left as it is.
 */
export async function registerPromptVersion(
  store: AiLogStore,
  prompt: PromptVersion,
): Promise<void> {
  const id = `${prompt.promptKey}@${prompt.version}`;
  if (registered.has(id)) return;
  registered.add(id);
  try {
    const response = await rest(
      store,
      "ai_prompt_versions?on_conflict=prompt_key,version",
      {
        method: "POST",
        body: JSON.stringify({
          prompt_key: prompt.promptKey,
          version: prompt.version,
          job_type: prompt.jobType,
          content: prompt.content,
        }),
        prefer: "resolution=ignore-duplicates,return=minimal",
      },
    );
    await response.body?.cancel();
    if (!response.ok) registered.delete(id);
  } catch {
    registered.delete(id);
  }
}

declare const EdgeRuntime:
  { waitUntil: (task: Promise<unknown>) => void } | undefined;

/** Lets a write finish after the response has gone. */
export function afterResponse(task: Promise<unknown>): void {
  if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(task);
}
