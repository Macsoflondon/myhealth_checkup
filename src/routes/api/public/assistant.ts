import { createFileRoute } from "@tanstack/react-router";
import { createUIMessageStreamResponse, type UIMessageChunk } from "ai";
import {
  ASSISTANT_INSTRUCTIONS,
  ASSISTANT_PROMPT_VERSION,
} from "@/lib/assistant/assistant-prompt";
import { ASSISTANT_RATE_RULES } from "@/lib/assistant/assistant-rate";
import { UNDER_AGE_NOTE } from "@/lib/assistant/reply-guard";
import {
  fixedReply,
  latestQuestion,
  startReply,
  toConversation,
  toStream,
} from "@/lib/assistant/reply.server";
import {
  sanitiseSignedHistory,
  signAssistantStream,
} from "@/lib/assistant/signed-history.server";
import {
  SEARCH_COLUMNS,
  searchTests,
  type ListedTest,
} from "@/lib/assistant/test-search.server";
import {
  secondsLeftInWindow,
  sharedRateLimitSeries,
} from "@/lib/server/shared-rate-limit";
import {
  AI_CEILING_REACHED,
  AI_PAUSED,
  aiCallRow,
  aiSkippedRow,
  countAiCalls,
  readAiPause,
  registerPromptVersion,
  writeAiLog,
} from "../../../../supabase/functions/_shared/ai-log";
import { catalogueReader } from "../../../../supabase/functions/_shared/catalogue";
import {
  claudePauseSeconds,
  resolveClaudeAccess,
  type ClaudeFailure,
} from "../../../../supabase/functions/_shared/claude";
import { urgentAdvice } from "../../../../supabase/functions/_shared/health-text";
import { isForUnder18 } from "../../../../supabase/functions/_shared/under-age";

const ASSISTANT = "site-assistant";
const MAX_BODY_BYTES = 64 * 1024;
/** Replies in any 24 hours, across all visitors. */
const DAILY_REPLIES = 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const NO_STORE = { "Cache-Control": "private, no-store" };
const BUSY = "The assistant is busy. Please try again shortly.";
const UNAVAILABLE =
  "The assistant is not available just now. You can search every test on the compare page.";
const DAY_FULL =
  "The assistant has reached its limit for today. You can search every test on the compare page.";
const YOUR_DAY_FULL =
  "You have reached today's limit for the assistant. You can search every test on the compare page.";
const SUPPORT_NOTE =
  "I have not looked for any tests, because talking to someone matters more right now. You can come back to this chat at any time.";

/** Faults that a visitor's next try can get past. */
const PASSING: ReadonlySet<ClaudeFailure> = new Set([
  "rate_limited",
  "overloaded",
  "timeout",
  "network",
  "service_error",
]);

const json = (
  status: number,
  message: string,
  headers: Record<string, string> = {},
) =>
  Response.json(
    { error: message },
    { status, headers: { ...NO_STORE, ...headers } },
  );

const readCatalogue = catalogueReader<ListedTest>(SEARCH_COLUMNS);

async function handle(request: Request): Promise<Response> {
  // Public by design: 10 a minute, 30 an hour and 100 a day per address, 300 an
  // hour in total. Fails closed, because every request that passes spends credits.
  const rate = await sharedRateLimitSeries(request, ASSISTANT_RATE_RULES);
  if (rate.outcome === "unavailable") return json(503, BUSY);
  if (rate.outcome === "limited_today") return json(429, YOUR_DAY_FULL);
  if (rate.outcome === "limited") {
    const windowSeconds = rate.rule.windowSeconds ?? 60;
    return json(
      429,
      windowSeconds > 60
        ? "The assistant has reached its hourly limit. Please try again later."
        : "You're sending messages quickly. Please wait a minute.",
      {
        "Retry-After": String(secondsLeftInWindow(Date.now(), windowSeconds)),
      },
    );
  }

  const url = process.env["SUPABASE_URL"];
  const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  const catalogueKey =
    process.env["SUPABASE_PUBLISHABLE_KEY"] ?? process.env["SUPABASE_ANON_KEY"];
  const signingSecret = process.env["CHAT_SIGNING_SECRET"];
  if (!url || !serviceKey || !catalogueKey || !signingSecret)
    return json(500, "The assistant is not configured.");

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return json(413, "Request too large.");
  let body: unknown;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES)
      return json(413, "Request too large.");
    body = JSON.parse(raw);
  } catch {
    return json(400, "Invalid request.");
  }
  const sanitised = await sanitiseSignedHistory(
    typeof body === "object" && body !== null && "messages" in body
      ? body.messages
      : null,
    signingSecret,
  );
  if ("error" in sanitised) {
    console.warn(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        endpoint: "/api/public/assistant",
        reason: sanitised.reason,
      }),
    );
    return json(400, "Invalid request.", { "X-Chat-Restart": "true" });
  }
  const { messages, aboutUnder18 } = sanitised;
  const question = latestQuestion(messages);
  if (!question?.trim()) return json(400, "Invalid request.");

  const leaving = new AbortController();
  request.signal.addEventListener("abort", () => leaving.abort());
  const respond = (chunks: AsyncGenerator<UIMessageChunk, void, void>) =>
    createUIMessageStreamResponse({
      headers: NO_STORE,
      stream: toStream(chunks, () => leaving.abort()).pipeThrough(
        signAssistantStream(signingSecret, aboutUnder18),
      ),
    });
  if (urgentAdvice(question)?.level === "crisis")
    return respond(fixedReply(SUPPORT_NOTE));
  // The page shows the advice for a child, or for an emergency, beside it.
  if (isForUnder18(question)) return respond(fixedReply(UNDER_AGE_NOTE));

  const access = resolveClaudeAccess((name) => process.env[name]);
  const store = { url, serviceKey };
  const context = {
    jobType: ASSISTANT,
    promptVersion: ASSISTANT_PROMPT_VERSION,
  };
  const [pause, repliesToday] = await Promise.all([
    access ? readAiPause(store, access.route) : null,
    countAiCalls(store, ASSISTANT, new Date(Date.now() - DAY_MS)),
  ]);
  // The hourly cap above still holds when the count cannot be read.
  if (repliesToday !== null && repliesToday >= DAILY_REPLIES) {
    await writeAiLog(store, aiSkippedRow(context, AI_CEILING_REACHED, 0));
    return json(503, DAY_FULL);
  }
  if (pause) {
    await writeAiLog(store, aiSkippedRow(context, AI_PAUSED, 0, pause.failure));
    return json(
      503,
      pause.failure && PASSING.has(pause.failure) ? BUSY : UNAVAILABLE,
    );
  }

  const reply = await startReply(toConversation(messages, aboutUnder18), {
    access,
    search: (input) =>
      searchTests(input, () => readCatalogue({ url, key: catalogueKey })),
    log: async (result, metadata) => {
      await Promise.all([
        writeAiLog(store, aiCallRow({ ...context, metadata }, result)),
        registerPromptVersion(store, {
          promptKey: ASSISTANT,
          version: ASSISTANT_PROMPT_VERSION,
          jobType: ASSISTANT,
          content: ASSISTANT_INSTRUCTIONS,
        }),
      ]);
    },
    signal: leaving.signal,
  });
  if (reply.ok) return respond(reply.chunks);
  const wait = claudePauseSeconds(reply.failure, reply.retryAfterSeconds);
  return json(
    503,
    PASSING.has(reply.failure) ? BUSY : UNAVAILABLE,
    wait > 0 ? { "Retry-After": String(wait) } : {},
  );
}

export const Route = createFileRoute("/api/public/assistant")({
  server: { handlers: { POST: ({ request }) => handle(request) } },
});
