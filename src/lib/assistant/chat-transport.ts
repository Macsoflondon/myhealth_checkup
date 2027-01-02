import { DefaultChatTransport, type UIMessage } from "ai";
import { aiToolFetch } from "@/lib/ai/ai-consent";

const send = aiToolFetch("anthropic");

/** The newest messages of a chat that the assistant reads. */
export const ASSISTANT_MAX_HISTORY = 20;

/** The server returns a generic error; the header identifies recoverable chat resets. */
export class ChatHistoryRejectedError extends Error {
  constructor() {
    super("Chat restarted.");
    this.name = "ChatHistoryRejectedError";
  }
}

/** The server turned the request down and said why in a sentence to show. */
export class AssistantRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AssistantRefusedError";
  }
}

export const assistantChatFetch: typeof fetch = async (input, init) => {
  const response = await send(input, init);
  if (response.ok) return response;
  if (
    response.status === 400 &&
    response.headers.get("X-Chat-Restart") === "true"
  )
    throw new ChatHistoryRejectedError();
  const body: unknown = await response
    .clone()
    .json()
    .catch(() => null);
  const message =
    typeof body === "object" && body !== null && "error" in body
      ? body.error
      : null;
  if (typeof message === "string" && message)
    throw new AssistantRefusedError(message);
  return response;
};

/** A reply the server signed when it was complete. */
const isSigned = ({ metadata }: UIMessage): boolean =>
  typeof metadata === "object" &&
  metadata !== null &&
  "historyProof" in metadata;

/**
 * What the page sends: the newest messages, and their words alone. The server
 * reads nothing else, and what a search found stays on the page. Sent back each
 * time, it filled the request after about eight searches, and every message
 * after that was refused.
 *
 * A reply the visitor stopped, or that broke off, was never signed. The server
 * refuses a history that holds one and the chat starts again, so it stays on
 * the page. The newest signed reply always goes: it says whether the chat is
 * about a child.
 */
export function historyToSend(messages: readonly UIMessage[]) {
  const sendable = messages.filter(
    (message) => message.role !== "assistant" || isSigned(message),
  );
  const newest = sendable.slice(-ASSISTANT_MAX_HISTORY);
  const lastReply = sendable.filter(({ role }) => role === "assistant").at(-1);
  return (
    lastReply && !newest.includes(lastReply)
      ? [lastReply, ...newest.slice(1)]
      : newest
  ).map(({ id, role, parts, metadata }) => ({
    id,
    role,
    parts: parts.flatMap((part) =>
      part.type === "text" ? [{ type: part.type, text: part.text }] : [],
    ),
    metadata,
  }));
}

export const assistantTransport = () =>
  new DefaultChatTransport({
    api: "/api/public/assistant",
    fetch: assistantChatFetch,
    prepareSendMessagesRequest: ({ messages }) => ({
      body: { messages: historyToSend(messages) },
    }),
  });
