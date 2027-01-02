// One question to Claude on behalf of a visitor, inside the time the page can
// wait. The caller always has its own rule-based answer: null here means
// "show that one". Each request leaves one row in ai_operation_logs.
import {
  AI_CEILING_REACHED,
  AI_CEILING_UNREAD,
  AI_PAUSED,
  afterResponse,
  aiCallRow,
  aiSkippedRow,
  registerPromptVersion,
  writeAiLog,
  type AiLogContext,
  type AiLogStore,
  type AiPause,
  type AiSkipReason,
} from "./ai-log.ts";
import {
  askClaudeForJson,
  type ClaudeAccess,
  type ClaudeFailure,
  type ClaudeJsonRequest,
} from "./claude.ts";
import type { Reservation } from "./public-ai-limits.ts";

/** A visitor gets an answer in about this long, with or without Claude. */
export const ANSWER_WITHIN_MS = 8_000;
/** Kept back for checking the answer and sending the page its reply. */
const RESERVE_MS = 300;
/** Below this Claude has no fair chance, however slow the database was. */
const MIN_CALL_MS = 3_000;

export const timeLeftForClaude = (startedAt: number, now = Date.now()) =>
  Math.max(MIN_CALL_MS, startedAt + ANSWER_WITHIN_MS - RESERVE_MS - now);

export interface VisitorAiRequest<T> {
  store: AiLogStore;
  access: ClaudeAccess | null;
  /** Read beside the catalogue, so checking for it costs no extra time. */
  pause: AiPause | null;
  /** Takes one call from the shared daily ceiling. */
  reserve: () => Promise<Reservation>;
  startedAt: number;
  log: AiLogContext;
  ask: Omit<ClaudeJsonRequest<T>, "timeoutMs">;
  /** Facts about the answer for the log row. Never its words. */
  describe?: (value: T) => AiLogContext["metadata"];
}

export async function askClaudeForVisitor<T>(
  request: VisitorAiRequest<T>,
): Promise<T | null> {
  const { store, access, pause, log, ask, startedAt } = request;
  const skipped = (
    reason: AiSkipReason,
    cause: ClaudeFailure | null = null,
  ) => {
    afterResponse(
      writeAiLog(
        store,
        aiSkippedRow(log, reason, Date.now() - startedAt, cause),
      ),
    );
    return null;
  };
  if (access && pause) return skipped(AI_PAUSED, pause.failure);
  if (access) {
    const reservation = await request.reserve();
    if (reservation !== "reserved")
      return skipped(
        reservation === "full" ? AI_CEILING_REACHED : AI_CEILING_UNREAD,
      );
  }

  const result = await askClaudeForJson(
    { ...ask, timeoutMs: timeLeftForClaude(startedAt) },
    access,
    { fetch: store.fetch },
  );
  const metadata = {
    ...log.metadata,
    ...(result.ok ? request.describe?.(result.value) : {}),
  };
  afterResponse(
    writeAiLog(
      store,
      aiCallRow({ ...log, metadata }, result, { fallbackUsed: true }),
    ),
  );
  if (access)
    afterResponse(
      registerPromptVersion(store, {
        promptKey: log.jobType,
        version: log.promptVersion,
        jobType: log.jobType,
        content: ask.system,
      }),
    );
  if (!result.ok)
    console.warn(`[${log.jobType}] rule-based answer used: ${result.message}`);
  return result.ok ? result.value : null;
}
