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

/**
 * What the page sends: the newest messages, and their words alone. The server
 * reads nothing else, and what a search found stays on the page. Sent back each
 * time, it filled the request after about eight searches, and every message
 * after that was refused.
 */
export const historyToSend = (messages: readonly UIMessage[]) =>
  messages
    .slice(-ASSISTANT_MAX_HISTORY)
    .map(({ id, role, parts, metadata }) => ({
      id,
      role,
      parts: parts.flatMap((part) =>
        part.type === "text" ? [{ type: part.type, text: part.text }] : [],
      ),
      metadata,
    }));

export const assistantTransport = () =>
  new DefaultChatTransport({
    api: "/api/public/assistant",
    fetch: assistantChatFetch,
    prepareSendMessagesRequest: ({ messages }) => ({
      body: { messages: historyToSend(messages) },
    }),
  });
