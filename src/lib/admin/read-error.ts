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

type Failure = { message: string; code?: string };

/** What the admin did: a refusal must not call a change a read. */
type Kind = "read" | "change" | "action";

const REFUSED: Record<Kind, string> = {
  read: "The database refused this read. Sign in again with your two-step code.",
  change:
    "The database refused this change. Sign in again with your two-step code.",
  action: "The server refused it. Sign in again with your two-step code.",
};

function toError(kind: Kind, error: Failure): Error {
  const code = error.code ?? "";
  if (NOT_THERE_YET.has(code)) return new Error(NOT_AVAILABLE_YET);
  if (/^PGRST30\d$/.test(code) || /jwt expired/i.test(error.message))
    return new Error("Your sign-in has expired. Sign in again.");
  // The admin server functions refuse with the one word "Unauthorized".
  if (code === "42501" || /^unauthori[sz]ed\b/i.test(error.message))
    return new Error(REFUSED[kind]);
  if (/failed to fetch|networkerror|load failed/i.test(error.message))
    return new Error(
      kind === "action"
        ? "The server could not be reached. Check your connection and try again."
        : "The database could not be reached. Check your connection.",
    );
  return new Error(error.message.trim() || "The database gave no reason.");
}

/** A failed read: a table, a view or a function that only reads. */
export const toReadError = (error: Failure): Error => toError("read", error);

/** What the database says for a value it does not take, in an admin's words. */
const NOT_TAKEN: Record<string, string> = {
  // One row was asked back and none came: row security hides a refused change.
  PGRST116:
    "Nothing changed. The record is gone, or your sign-in needs its two-step code.",
  "23505": "This is saved already, so nothing changed.",
  "23502": "A value is missing, so nothing was saved.",
  "23503": "It names a record that no longer exists, so nothing was saved.",
};

/** A failed change: an insert, an update, a delete or a function that writes. */
export const toWriteError = (error: Failure): Error => {
  const known = NOT_TAKEN[error.code ?? ""];
  return known ? new Error(known) : toError("change", error);
};

/**
 * Why something an admin pressed did not run, in words, for a call to one of
 * our server functions. Only a refused sign-in tells them to sign in again.
 */
export const actionErrorText = (error: unknown): string =>
  errorText(error instanceof Error ? toError("action", error) : error);

/**
 * edgeInvoke puts "scrape-and-verify [503]: " before what a function said, and
 * "scrape-and-verify: " before its own words when no answer came.
 */
const FUNCTION_PREFIX = /^(?:[a-z0-9-]+ \[\d{3}\]|[a-z0-9]+(?:-[a-z0-9]+)+): /;

/** What an admin reads when a call failed before our own code could answer. */
function transportText(message: string): string | null {
  if (/^(?:Network|Relay) error\b/.test(message))
    return "The server could not be reached. Check your connection and try again.";
  // An error page of the host, not a sentence of ours.
  if (/^\s*</.test(message))
    return "The server answered with an error page. Try again in a few minutes.";
  return null;
}

export const errorText = (error: unknown): string => {
  if (!(error instanceof Error) || !error.message)
    return "No reason was given.";
  const message = error.message.replace(FUNCTION_PREFIX, "");
  return transportText(message) ?? message;
};
