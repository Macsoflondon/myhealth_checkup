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
  const response = await fetch(input, init);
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
