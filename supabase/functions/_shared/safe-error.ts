// Imports nothing and names no runtime, so the functions and the site share it.

const MAX_ERROR_LENGTH = 500;

/** Thrown-error text made safe to store: no emails, bounded length. */
export function safeErrorMessage(error: unknown): string {
  const raw =
    error instanceof Error
      ? `${error.name}: ${error.message}`
      : typeof error === "string"
        ? error
        : "Unknown error";
  return raw
    .replace(/[\w.+-]+(?:@|%40)[\w-]+(?:\.[\w-]+)+/gi, "[email]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_ERROR_LENGTH);
}
