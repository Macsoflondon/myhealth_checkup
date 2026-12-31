import { FunctionsHttpError } from "@supabase/supabase-js";

/**
 * The sentence a function gave when it refused: a missing field, too many
 * requests, an email that could not be sent. Without this a form shows
 * "Edge Function returned a non-2xx status code". Falls back to `otherwise`
 * when the function gave none.
 */
export async function refusalSentence(
  error: unknown,
  otherwise: string,
): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    try {
      const answer: unknown = await error.context.json();
      if (
        answer &&
        typeof answer === "object" &&
        "error" in answer &&
        typeof answer.error === "string" &&
        answer.error
      )
        return answer.error;
    } catch {
      // The answer was not JSON.
    }
  }
  return otherwise;
}
