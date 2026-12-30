/**
 * Turns a failed database read into a sentence an admin can act on.
 *
 * A release puts the site live a few minutes before its migrations finish, so
 * a function or table the database does not know yet is named as that, not as
 * a fault.
 */
export const NOT_AVAILABLE_YET =
  "Not available yet. The database update that came with this version is still being applied. Try again in a few minutes.";

/** Postgres and PostgREST codes for a missing function, table or column. */
const NOT_THERE_YET = new Set([
  "PGRST202",
  "PGRST204",
  "PGRST205",
  "42883",
  "42P01",
  "42703",
]);

export function toReadError(error: { message: string; code?: string }): Error {
  const code = error.code ?? "";
  if (NOT_THERE_YET.has(code)) return new Error(NOT_AVAILABLE_YET);
  if (/^PGRST30\d$/.test(code) || /jwt expired/i.test(error.message))
    return new Error("Your sign-in has expired. Sign in again.");
  if (code === "42501")
    return new Error(
      "The database refused this request. Sign in again with your two-step code.",
    );
  // The admin server functions refuse with this one word.
  if (/^unauthori[sz]ed\b/i.test(error.message))
    return new Error(
      "Your sign-in was refused. Sign in again with your two-step code.",
    );
  if (/failed to fetch|networkerror|load failed/i.test(error.message))
    return new Error(
      "The database could not be reached. Check your connection.",
    );
  return new Error(error.message.trim() || "The database gave no reason.");
}

/**
 * Why something an admin pressed did not run, in words. Only a refused
 * sign-in tells them to sign in again.
 */
export function actionErrorText(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  if (/^Unauthorized\b/.test(message))
    return "The server refused it. Sign in again with your two-step code.";
  if (/failed to fetch|networkerror|load failed/i.test(message))
    return "The server could not be reached. Check your connection and try again.";
  return errorText(error);
}
/** edgeInvoke puts "scrape-and-verify [503]: " before what a function said. */
const FUNCTION_PREFIX = /^[a-z0-9-]+ \[\d{3}\]: /;

export const errorText = (error: unknown): string =>
  error instanceof Error && error.message
    ? error.message.replace(FUNCTION_PREFIX, "")
    : "No reason was given.";
