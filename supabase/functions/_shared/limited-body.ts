// Reads a request or response body up to a limit, so one oversized or endless
// body cannot use up a function's memory. Imports nothing, so Deno and Vitest both
// load it.

/** A provider page, feed or sitemap. The largest read today is under 1 MB. */
export const PAGE_MAX_BYTES = 20_000_000;

/**
 * The body, or null when it is longer than `maxBytes`. A stated length over
 * the limit is refused before anything is read, and a body that states none,
 * or a false one, is dropped as soon as it passes the limit.
 */
export async function limitedBytes(
  response: Pick<Response, "headers" | "body">,
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(response.headers.get("content-length") ?? 0) > maxBytes) {
    await response.body?.cancel();
    return null;
  }
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const parts: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maxBytes) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const bytes = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.byteLength;
  }
  return bytes;
}

/** The body as text. Throws when it is longer than `maxBytes`. */
export async function limitedText(
  response: Response,
  maxBytes = PAGE_MAX_BYTES,
): Promise<string> {
  const bytes = await limitedBytes(response, maxBytes);
  if (!bytes) throw new Error(`Answer longer than ${maxBytes} bytes`);
  return new TextDecoder().decode(bytes);
}
