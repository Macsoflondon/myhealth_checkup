import type { UIMessage, UIMessageChunk } from "ai";
import { isForUnder18 } from "../../../supabase/functions/_shared/under-age";
import { sanitiseUserText } from "./assistant-prompt";
import { ASSISTANT_MAX_HISTORY } from "./chat-transport";

const MAX_REPLY_TEXT = 4000;
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const encoder = new TextEncoder();

const signingKey = (secret: string) =>
  crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );

/** The mark is signed only when set, so a chat stored before it still holds. */
const payload = (
  id: string,
  texts: string[],
  issuedAt: number,
  under18: boolean,
) =>
  encoder.encode(
    JSON.stringify([
      "mhc-assistant-history-v1",
      id,
      texts,
      issuedAt,
      ...(under18 ? ["under-18"] : []),
    ]),
  );

export const signAssistantReply = async (
  secret: string,
  id: string,
  texts: string[],
  issuedAt = Date.now(),
  /** The chat is about someone under 18, and stays so to its end. */
  under18 = false,
) => {
  const signature = await crypto.subtle.sign(
    "HMAC",
    await signingKey(secret),
    payload(id, texts, issuedAt, under18),
  );
  return {
    issuedAt,
    ...(under18 ? { under18 } : {}),
    signature: Array.from(new Uint8Array(signature), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join(""),
  };
};

/** What a reply's proof states, or null when the proof does not hold. */
const verifyReply = async (
  secret: string,
  id: string,
  texts: string[],
  metadata: unknown,
): Promise<{ issuedAt: number; under18: boolean } | null> => {
  if (
    !metadata ||
    typeof metadata !== "object" ||
    !("historyProof" in metadata)
  )
    return null;
  const proof = metadata.historyProof;
  if (
    !proof ||
    typeof proof !== "object" ||
    !("signature" in proof) ||
    !("issuedAt" in proof)
  )
    return null;
  const { signature, issuedAt } = proof;
  const under18 = "under18" in proof && proof.under18 === true;
  if (
    typeof signature !== "string" ||
    !/^[a-f0-9]{64}$/.test(signature) ||
    typeof issuedAt !== "number" ||
    !Number.isSafeInteger(issuedAt) ||
    issuedAt > Date.now() ||
    Date.now() - issuedAt > MAX_AGE_MS
  )
    return null;
  const bytes = Uint8Array.from(signature.match(/.{2}/g) ?? [], (pair) =>
    Number.parseInt(pair, 16),
  );
  const holds = await crypto.subtle.verify(
    "HMAC",
    await signingKey(secret),
    bytes,
    payload(id, texts, issuedAt, under18),
  );
  return holds ? { issuedAt, under18 } : null;
};

/**
 * Only authenticated server replies may become assistant-role model context.
 *
 * aboutUnder18 is true once any message, or the mark in any signed reply, says
 * that the chat is about someone under 18. It is read before the history is cut,
 * and the next reply carries the mark on, so a long chat cannot forget it.
 */
export const sanitiseSignedHistory = async (
  raw: unknown,
  secret: string,
): Promise<
  | { messages: UIMessage[]; aboutUnder18: boolean }
  | { error: 400; reason: "invalid_request" | "invalid_assistant_reply" }
> => {
  if (!Array.isArray(raw) || raw.length === 0)
    return { error: 400, reason: "invalid_request" };
  const messages: UIMessage[] = [];
  let aboutUnder18 = false;
  // Verify the whole request, including replies outside the model context window.
  for (const entry of raw) {
    if (!entry || typeof entry !== "object")
      return { error: 400, reason: "invalid_request" };
    const m = entry as {
      id?: unknown;
      role?: unknown;
      parts?: unknown;
      metadata?: unknown;
    };
    if (m.role !== "user" && m.role !== "assistant") continue;
    if (!Array.isArray(m.parts))
      return {
        error: 400,
        reason:
          m.role === "assistant"
            ? "invalid_assistant_reply"
            : "invalid_request",
      };
    const texts = m.parts.flatMap((part: unknown) => {
      if (
        !part ||
        typeof part !== "object" ||
        !("type" in part) ||
        part.type !== "text" ||
        !("text" in part) ||
        typeof part.text !== "string"
      )
        return [];
      return [m.role === "user" ? sanitiseUserText(part.text) : part.text];
    });
    const id = typeof m.id === "string" ? m.id : crypto.randomUUID();
    const proof =
      m.role === "assistant"
        ? await verifyReply(secret, id, texts, m.metadata)
        : null;
    if (m.role === "assistant" && proof === null)
      return { error: 400, reason: "invalid_assistant_reply" };
    aboutUnder18 ||=
      proof?.under18 ?? (m.role === "user" && isForUnder18(texts.join("\n")));
    messages.push({
      id,
      role: m.role,
      ...(proof === null ? {} : { metadata: { issuedAt: proof.issuedAt } }),
      parts: texts.map((text) => ({
        type: "text",
        text: m.role === "assistant" ? text.slice(0, MAX_REPLY_TEXT) : text,
      })),
    });
  }
  return messages.some((message) => message.role === "user")
    ? { messages: messages.slice(-ASSISTANT_MAX_HISTORY), aboutUnder18 }
    : { error: 400, reason: "invalid_request" };
};

/** Sign only completed streams, using exactly the text parts delivered to the browser. */
export const signAssistantStream = (secret: string, under18 = false) => {
  const state = { id: "", failed: false };
  const texts = new Map<string, string>();
  return new TransformStream<UIMessageChunk, UIMessageChunk>({
    async transform(chunk, controller) {
      if (chunk.type === "start") state.id = chunk.messageId ?? "";
      if (chunk.type === "error" || chunk.type === "abort") state.failed = true;
      if (chunk.type === "text-start") texts.set(chunk.id, "");
      if (chunk.type === "text-delta")
        texts.set(chunk.id, (texts.get(chunk.id) ?? "") + chunk.delta);
      if (chunk.type === "finish" && state.id && !state.failed) {
        const historyProof = await signAssistantReply(
          secret,
          state.id,
          [...texts.values()],
          Date.now(),
          under18,
        );
        controller.enqueue({ ...chunk, messageMetadata: { historyProof } });
      } else controller.enqueue(chunk);
    },
  });
};
