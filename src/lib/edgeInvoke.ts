import { supabase } from "@/integrations/supabase/client";
import {
  FunctionsHttpError,
  FunctionsRelayError,
  FunctionsFetchError,
} from "@supabase/supabase-js";

/** A function's refusal, with what it answered. */
export class EdgeFunctionError extends Error {
  constructor(
    message: string,
    readonly status: number | undefined,
    /** The parsed answer, or undefined when it was not JSON. */
    readonly body: unknown,
  ) {
    super(message);
    this.name = "EdgeFunctionError";
  }
}

/**
 * Wrapper around supabase.functions.invoke that surfaces real error messages
 * instead of the opaque "Edge Function returned a non-2xx status code".
 *
 * It reads the function's response body when it errors and returns the JSON
 * `error` field (or raw text) as the thrown message.
 */
export async function edgeInvoke<T = unknown>(
  name: string,
  body?: Record<string, unknown>,
  options: { timeoutMs?: number } = {},
): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>(name, {
    body,
    ...(options.timeoutMs ? { timeout: options.timeoutMs } : {}),
  });
  if (!error) return data as T;

  let message = error.message || `Edge function ${name} failed`;
  let status: number | undefined;
  let answer: unknown;

  if (error instanceof FunctionsHttpError) {
    status = error.context?.status;
    try {
      // context.body can be a ReadableStream / Response — clone it as text
      const raw = await error.context.text?.();
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          answer = parsed;
          message = parsed.error || parsed.message || raw;
        } catch {
          message = raw;
        }
      }
    } catch {
      /* swallow */
    }
  } else if (error instanceof FunctionsRelayError) {
    message = `Relay error: ${error.message}`;
  } else if (
    options.timeoutMs &&
    error instanceof FunctionsFetchError &&
    (error.context as { name?: unknown } | null)?.name === "AbortError"
  ) {
    message = `No answer came within ${Math.round(options.timeoutMs / 1000)} seconds. It may still be running, so look for its result before you start it again.`;
  } else if (error instanceof FunctionsFetchError) {
    message = `Network error reaching ${name}: ${error.message}`;
  }

  const err = new EdgeFunctionError(
    `${name}${status ? ` [${status}]` : ""}: ${message}`,
    status,
    answer,
  );

  console.error("[edgeInvoke]", name, status, message);
  throw err;
}
