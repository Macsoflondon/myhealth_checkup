import type { UIMessage, UIMessageChunk } from "ai";
import type {
  ClaudeAccess,
  ClaudeError,
  ClaudeResult,
  ClaudeUsage,
} from "../../../supabase/functions/_shared/claude";
import {
  openClaudeTurn,
  type ClaudeBlock,
  type ClaudeMessage,
  type ClaudeTurn,
  type OpenClaudeTurn,
} from "../../../supabase/functions/_shared/claude-stream";
import { removeIdentifiers } from "../../../supabase/functions/_shared/health-text";
import { isForUnder18 } from "../../../supabase/functions/_shared/under-age";
import { ASSISTANT_INSTRUCTIONS, ASSISTANT_MODEL } from "./assistant-prompt";
import {
  addAmounts,
  addFacts,
  noFacts,
  replyGuard,
  type ReplyFacts,
} from "./reply-guard";
import { SEARCH_TOOL, type SearchAnswer } from "./test-search.server";

/** Searching, thinking and writing together. */
const REPLY_WITHIN_MS = 60_000;
const MAX_TOKENS = 4_000;
const SEARCH_ROUNDS = 3;
const SEARCHES_AT_ONCE = 4;
/** The price read has no limit of its own, and a slow one must not hold a reply. */
const SEARCH_WITHIN_MS = 10_000;
/** Prices are read from the providers about every 6 hours. */
const PRICE_HOLDS_MS = 6 * 60 * 60 * 1000;

export const FAILED_NOTE =
  "Sorry, I could not finish this answer. Please try again.";
export const REFUSED_NOTE =
  "Sorry, I cannot help with that. I can answer questions about the tests we compare, their prices and how the site works.";

/** The search's answer, or an error for Claude when it takes too long. */
async function within(
  search: Promise<SearchAnswer>,
  ms: number,
): Promise<SearchAnswer> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<SearchAnswer>((resolve) => {
    timer = setTimeout(
      () => resolve({ error: "The search took too long. Say so." }),
      ms,
    );
  });
  try {
    return await Promise.race([search, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** What Claude is told when it searches in a chat about a child. */
export const NOT_FOR_A_CHILD =
  "No search was made. The tests listed are for adults, and this one would be for someone under 18. Name no test, price or provider. Say that a GP is the right first step.";

const textOf = ({ parts }: UIMessage) =>
  parts.flatMap((part) => (part.type === "text" ? [part.text] : []));

/** A visitor's latest message, or null when the last word was not theirs. */
export function latestQuestion(messages: readonly UIMessage[]): string | null {
  const last = messages[messages.length - 1];
  return last?.role === "user" ? textOf(last).join("\n") : null;
}

const isRecent = ({ metadata }: UIMessage): boolean =>
  typeof metadata === "object" &&
  metadata !== null &&
  "issuedAt" in metadata &&
  typeof metadata.issuedAt === "number" &&
  Date.now() - metadata.issuedAt < PRICE_HOLDS_MS;

const ADULT =
  "(?:me|myself|an adult|my (?:husband|wife|partner|mum|mother|dad|father|parents?))";
/**
 * The visitor is now asking for a grown-up: "and one for me", "a test for my
 * husband", "I am 40". "Find the cheapest for me" is a favour, not a patient,
 * and "is it ok for my partner to take him" is still about the child.
 */
const FOR_AN_ADULT = new RegExp(
  `\\b(?:tests?|kits?|an? (?:\\w+ )?check|profiles?|panels?|something) (?:for|about) ${ADULT}\\b(?! to\\b)|(?:^|[.,?!]|\\b(?:and|now|but|or|about)) *(?:one )?for ${ADULT}\\b(?! to\\b)|\\b(?:it|this)(?:['\u2019]s| is| would be) for ${ADULT}\\b|\\b(?:i am|i['\u2019]?m) (?:1[89]|[2-9]\\d)\\b`,
  "i",
);

/**
 * True when the chat is about a test for someone under 18. The newest message
 * that says who the test is for decides, so "how much is it?" after "for my 5
 * year old" is still about the child.
 */
export function isAboutUnder18(messages: readonly UIMessage[]): boolean {
  for (const message of [...messages].reverse()) {
    if (message.role !== "user") continue;
    const words = textOf(message).join("\n");
    if (isForUnder18(words)) return true;
    if (FOR_AN_ADULT.test(words)) return false;
  }
  return false;
}

export interface Conversation {
  messages: ClaudeMessage[];
  facts: ReplyFacts;
  /** The chat is about someone under 18, so no test may be shown. */
  noTests: boolean;
}

/**
 * The checked history as Claude takes it: it starts with the visitor, holds no
 * empty message, and a visitor's words have their personal details taken out.
 * Prices and pages in an earlier reply were checked when it was written, so a
 * recent one can be repeated. An older price has to be searched for again.
 */
export function toConversation(messages: readonly UIMessage[]): Conversation {
  const facts = noFacts();
  const out: ClaudeMessage[] = [];
  for (const message of messages) {
    const words = textOf(message).join("\n");
    const mine = message.role === "assistant";
    const content = mine ? words.trim() : removeIdentifiers(words).text;
    if (!content || (mine && out.length === 0)) continue;
    if (!mine) addAmounts(facts, content);
    else if (isRecent(message)) addFacts(facts, content);
    out.push({ role: mine ? "assistant" : "user", content });
  }
  return { messages: out, facts, noTests: isAboutUnder18(messages) };
}

export interface ReplyDeps {
  access: ClaudeAccess | null;
  search: (input: Record<string, unknown>) => Promise<SearchAnswer>;
  /** One row for the whole reply. Never holds its words. */
  log: (
    result: ClaudeResult<unknown>,
    facts: Record<string, number | boolean>,
  ) => Promise<void>;
  /** Ends the reply when the visitor leaves. */
  signal: AbortSignal;
  fetch?: typeof fetch;
}

/**
 * Starts a reply. A failure before the first word comes back as a value, so
 * the page can say what happened in place of an empty reply.
 */
export async function startReply(
  conversation: Conversation,
  deps: ReplyDeps,
): Promise<
  ClaudeError | { ok: true; chunks: AsyncGenerator<UIMessageChunk, void, void> }
> {
  const startedAt = Date.now();
  const open = (
    messages: readonly ClaudeMessage[],
    mayUseTools: boolean,
    runId: string | null,
  ) =>
    openClaudeTurn(
      {
        model: ASSISTANT_MODEL,
        system: ASSISTANT_INSTRUCTIONS,
        messages,
        tools: [SEARCH_TOOL],
        mayUseTools,
        effort: "low",
        maxTokens: MAX_TOKENS,
        timeoutMs: Math.max(0, startedAt + REPLY_WITHIN_MS - Date.now()),
        signal: deps.signal,
        runId,
      },
      deps.access,
      { fetch: deps.fetch },
    );
  const first = await open(conversation.messages, true, null);
  if (!first.ok) {
    await deps.log(first, {});
    return first;
  }
  return {
    ok: true,
    chunks: writeReply(first, conversation, deps, open, startedAt),
  };
}

async function* writeReply(
  first: OpenClaudeTurn,
  { messages: history, facts, noTests }: Conversation,
  deps: ReplyDeps,
  open: (
    messages: readonly ClaudeMessage[],
    mayUseTools: boolean,
    runId: string | null,
  ) => Promise<OpenClaudeTurn | ClaudeError>,
  startedAt: number,
): AsyncGenerator<UIMessageChunk, void, void> {
  const messages = [...history];
  const guard = replyGuard(facts, { noTests });
  const usage: ClaudeUsage = { inputTokens: 0, outputTokens: 0 };
  let result: ClaudeResult<ClaudeTurn> | null = null;
  /** False while the visitor can still leave before the reply is complete. */
  let complete = false;
  let turns = 0;
  let searches = 0;
  let parts = 0;

  const whole = function* (text: string): Generator<UIMessageChunk> {
    const id = `text-${++parts}`;
    yield { type: "text-start", id };
    yield { type: "text-delta", id, delta: text };
    yield { type: "text-end", id };
  };

  /** Shows one turn's checked words as they arrive. */
  const readTurn = async function* (
    turn: OpenClaudeTurn,
  ): AsyncGenerator<UIMessageChunk, ClaudeResult<ClaudeTurn>, void> {
    const id = `text-${++parts}`;
    let begun = false;
    const show = function* (delta: string): Generator<UIMessageChunk> {
      if (!delta || (!begun && delta.trim() === "")) return;
      if (!begun) yield { type: "text-start", id };
      begun = true;
      yield { type: "text-delta", id, delta };
    };
    const reader = turn.read();
    let next = await reader.next();
    while (!next.done) {
      yield* show(guard.push(next.value));
      next = await reader.next();
    }
    yield* show(guard.finish());
    if (begun) yield { type: "text-end", id };
    return next.value;
  };

  try {
    yield { type: "start", messageId: crypto.randomUUID() };
    yield { type: "start-step" };
    let turn: OpenClaudeTurn | ClaudeError = first;
    for (let round = 1; ; round++) {
      turns++;
      result = turn.ok ? yield* readTurn(turn) : turn;
      usage.inputTokens += result.usage?.inputTokens ?? 0;
      usage.outputTokens += result.usage?.outputTokens ?? 0;
      if (!turn.ok || !result.ok || result.value.toolCalls.length === 0) break;

      const { content, toolCalls } = result.value;
      for (const { id, name, input } of toolCalls)
        yield {
          type: "tool-input-available",
          toolCallId: id,
          toolName: name,
          input,
        };
      const answers = await Promise.all(
        toolCalls.map(({ name, input }, index): Promise<SearchAnswer> => {
          if (name !== SEARCH_TOOL.name)
            return Promise.resolve({ error: "There is no such tool." });
          if (index >= SEARCHES_AT_ONCE)
            return Promise.resolve({ error: "Too many searches at once." });
          if (noTests) return Promise.resolve({ error: NOT_FOR_A_CHILD });
          searches++;
          return within(deps.search(input), SEARCH_WITHIN_MS);
        }),
      );
      const replies: ClaudeBlock[] = [];
      for (const [index, { id }] of toolCalls.entries()) {
        const answer = answers[index] ?? { error: "The search failed." };
        const failed = "error" in answer;
        const text = JSON.stringify(answer);
        if (!failed) addFacts(facts, text);
        replies.push({
          type: "tool_result",
          tool_use_id: id,
          content: text,
          ...(failed ? { is_error: true } : {}),
        });
        yield failed
          ? {
              type: "tool-output-error",
              toolCallId: id,
              errorText: answer.error,
            }
          : { type: "tool-output-available", toolCallId: id, output: answer };
      }
      messages.push(
        { role: "assistant", content },
        { role: "user", content: replies },
      );
      yield { type: "finish-step" };
      yield { type: "start-step" };
      turn = await open(messages, round < SEARCH_ROUNDS, turn.runId);
    }
    const note = result.ok
      ? guard.closing()
      : result.failure === "refused"
        ? REFUSED_NOTE
        : FAILED_NOTE;
    complete = true;
    if (note) yield* whole(note);
    yield { type: "finish-step" };
    yield { type: "finish" };
  } finally {
    const last: ClaudeResult<unknown> = (complete ? result : null) ?? {
      ok: false,
      failure: "cancelled",
      message: "The visitor left before the reply was finished.",
      httpStatus: null,
      retryAfterSeconds: null,
      model: ASSISTANT_MODEL,
      usage: null,
      route: deps.access?.route ?? null,
      latencyMs: 0,
      attempts: 0,
      requestId: null,
    };
    await deps.log(
      {
        ...last,
        usage: usage.outputTokens > 0 ? usage : null,
        latencyMs: Date.now() - startedAt,
        attempts: turns,
      },
      {
        searches,
        left_out_price: guard.leftOut.price,
        left_out_time: guard.leftOut.time,
        left_out_other: guard.leftOut.other,
        left_out_advice: guard.leftOut.advice,
        left_out_tests: guard.leftOut.tests,
      },
    );
  }
}

/** A short reply from the site itself, with no AI. */
export async function* fixedReply(
  text: string,
): AsyncGenerator<UIMessageChunk, void, void> {
  yield { type: "start", messageId: crypto.randomUUID() };
  yield { type: "start-step" };
  yield { type: "text-start", id: "text-1" };
  yield { type: "text-delta", id: "text-1", delta: text };
  yield { type: "text-end", id: "text-1" };
  yield { type: "finish-step" };
  yield { type: "finish" };
}

/** Chunks as a stream that ends the work behind it when nobody is reading. */
export function toStream(
  chunks: AsyncGenerator<UIMessageChunk, void, void>,
  onLeave: () => void,
): ReadableStream<UIMessageChunk> {
  return new ReadableStream<UIMessageChunk>({
    async pull(controller) {
      const next = await chunks.next();
      if (next.done) controller.close();
      else controller.enqueue(next.value);
    },
    async cancel() {
      onLeave();
      await chunks.return();
    },
  });
}
