// One row in public.edge_function_logs per invocation, written with the
// service role after the response is ready. Logging never delays or fails a
// response: the write is handed to EdgeRuntime.waitUntil and every error is
// swallowed.
//
// A row holds the function name, outcome, HTTP status, duration and who
// triggered it. It never holds a request body, a URL, a header value or an
// address. error_message is a sentence for an admin, so it names no status
// code (http_status holds it). When a scheduled or server call fails it is the
// "error" sentence of the function's JSON answer, so the health check can say
// what went wrong. Otherwise it says what the status means. For a thrown error
// it is the error's message. Email addresses are removed and it holds at most
// 500 characters. Nothing is kept from an answer to a visitor or an admin.
//
// Imports pure helpers only, so Deno tests and Vitest can both load it.
import { answerInWords } from "./answer-words.ts";
import { safeErrorMessage } from "./safe-error.ts";

export { safeErrorMessage };

/**
 * Who a function is for. "visitors": the public site, signed in or not.
 * "admins": Crux Control. Neither has a schedule, so a call that says it is
 * pg_cron is not believed. Left out: the function has a schedule.
 */
export type Audience = "visitors" | "admins";

export type TriggeredBy = "cron" | "admin" | "public" | "service";

export interface InvocationLogRow {
  function_name: string;
  status: "success" | "error";
  http_status: number | null;
  duration_ms: number;
  error_message: string | null;
  triggered_by: TriggeredBy;
}

declare const EdgeRuntime:
  { waitUntil: (task: Promise<unknown>) => void } | undefined;

/**
 * Who called, from the request alone. A label for the log, never an
 * authorisation decision: tokens are read, not verified.
 *  - cron: pg_cron calls arrive through pg_net, or carry a sync secret header
 *    (a refused one is relabelled: see callerAfterAnswer)
 *  - service: another server holding the service role key
 *  - admin: a signed-in user's token, for a function that only accepts admins
 *  - public: everything else, and a signed-in user of a function that serves
 *    visitors and members
 */
export function triggeredBy(
  req: Request,
  serviceRoleKey: string,
  audience?: Audience,
): TriggeredBy {
  if (serviceRoleKey && holdsServiceKey(req, serviceRoleKey) && audience)
    return "service";
  const agent = req.headers.get("user-agent") ?? "";
  if (
    !audience &&
    (/^pg_net\b/i.test(agent) ||
      req.headers.has("x-mhc-sync-secret") ||
      req.headers.has("x-cron-secret"))
  )
    return "cron";
  const auth = req.headers.get("authorization") ?? "";
  const bearer = /^Bearer\s+(.+)$/i.exec(auth)?.[1]?.trim() ?? "";
  if (!bearer) return "public";
  if (serviceRoleKey && bearer === serviceRoleKey) return "service";
  const payload = bearer.split(".")[1];
  if (!payload) return "public";
  try {
    const padded = payload.replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(padded)) as { role?: unknown };
    if (claims.role === "service_role") return audience ? "public" : "service";
    if (claims.role === "authenticated")
      return audience === "visitors" ? "public" : "admin";
  } catch {
    // Not a readable token: treated as an anonymous caller.
  }
  return "public";
}

/**
 * The label kept once the answer is known. "cron", and "service" read from an
 * unverified token, rest on headers anyone can send. A 401 or 403 means the
 * function did not accept them, and a 405 that it stopped before it looked, so the call is a refused visitor and not a
 * failed scheduled run. A caller holding the real service role key stays
 * "service": its refusal is a fault of ours.
 */
export function callerAfterAnswer(
  caller: TriggeredBy,
  httpStatus: number,
  provenService: boolean,
): TriggeredBy {
  const refused = [401, 403, 405].includes(httpStatus);
  const claimed = caller === "cron" || caller === "service";
  return refused && claimed && !provenService ? "public" : caller;
}

/** Whether the request carries the service role key itself. */
function holdsServiceKey(req: Request, serviceRoleKey: string): boolean {
  const auth = req.headers.get("authorization") ?? "";
  const bearer = /^Bearer\s+(.+)$/i.exec(auth)?.[1]?.trim() ?? "";
  return serviceRoleKey !== "" && bearer === serviceRoleKey;
}

/**
 * A scheduled or server call that gets any error status has failed. A public
 * or admin caller getting a 4xx is the function working as designed, so only
 * 5xx counts as an error there.
 */
export function outcome(
  httpStatus: number,
  caller: TriggeredBy,
): "success" | "error" {
  if (httpStatus >= 500) return "error";
  if (httpStatus >= 400 && (caller === "cron" || caller === "service"))
    return "error";
  return "success";
}

export function buildInvocationRow(input: {
  functionName: string;
  caller: TriggeredBy;
  durationMs: number;
  httpStatus?: number;
  /** Why the call failed, in the function's own words. */
  reason?: string | null;
  thrown?: unknown;
}): InvocationLogRow {
  const threw = input.thrown !== undefined;
  const httpStatus = threw ? null : (input.httpStatus ?? null);
  const status = threw
    ? "error"
    : outcome(input.httpStatus ?? 200, input.caller);
  return {
    function_name: input.functionName.slice(0, 100),
    status,
    http_status: httpStatus,
    duration_ms: Math.max(0, Math.round(input.durationMs)),
    error_message: threw
      ? safeErrorMessage(input.thrown)
      : status === "error"
        ? safeErrorMessage(
            input.reason
              ? input.reason
              : `It ${answerInWords(httpStatus ?? 500)} and gave no reason.`,
          )
        : null,
    triggered_by: input.caller,
  };
}

async function writeRow(row: InvocationLogRow): Promise<void> {
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) return;
    const res = await fetch(`${url}/rest/v1/edge_function_logs`, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify(row),
      signal: AbortSignal.timeout(5000),
    });
    await res.body?.cancel();
  } catch {
    // Logging must never surface.
  }
}

/** The "error" sentence of a JSON answer, or null. Never any other field. */
async function statedReason(answer: Response): Promise<string | null> {
  try {
    const body: unknown = await answer.json();
    const error =
      body !== null && typeof body === "object"
        ? (body as Record<string, unknown>)["error"]
        : null;
    return typeof error === "string" && error.trim() ? error : null;
  } catch {
    return null;
  }
}

/** A copy of a failed scheduled or server call's JSON answer, else null. */
function failedAnswer(
  response: Response,
  caller: TriggeredBy,
): Response | null {
  if (caller !== "cron" && caller !== "service") return null;
  if (outcome(response.status, caller) !== "error" || !response.body)
    return null;
  if (!response.headers.get("content-type")?.includes("json")) return null;
  return response.clone();
}

function record(row: InvocationLogRow | Promise<InvocationLogRow>): void {
  try {
    const task = Promise.resolve(row).then(writeRow);
    if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(task);
  } catch {
    // Logging must never surface.
  }
}

/**
 * The most rows one running copy of a function writes in a minute for visitors.
 * Without it one caller could fill the log: a refused call costs the caller
 * nothing. The busiest page sends well under this. Scheduled, server and admin
 * calls are always written.
 */
export const VISITOR_ROWS_A_MINUTE = 120;

export function visitorRowBudget(
  limit: number = VISITOR_ROWS_A_MINUTE,
  now: () => number = Date.now,
): (caller: TriggeredBy) => boolean {
  let minute = -1;
  let used = 0;
  return (caller) => {
    if (caller !== "public") return true;
    const current = Math.floor(now() / 60_000);
    if (current !== minute) {
      minute = current;
      used = 0;
    }
    used += 1;
    return used <= limit;
  };
}

type Handler = (req: Request) => Response | Promise<Response>;

/**
 * Wraps a Deno.serve handler. CORS preflights are not logged. A function with
 * no schedule names its audience (see Audience).
 */
export function withInvocationLog(
  functionName: string,
  handler: Handler,
  audience?: Audience,
): (req: Request) => Promise<Response> {
  const mayWrite = visitorRowBudget();
  return async (req) => {
    if (req.method === "OPTIONS") return await handler(req);
    const started = Date.now();
    let caller: TriggeredBy = "public";
    let provenService = false;
    try {
      const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
      caller = triggeredBy(req, key, audience);
      provenService = holdsServiceKey(req, key);
    } catch {
      // Keep the default label.
    }
    try {
      const response = await handler(req);
      caller = callerAfterAnswer(caller, response.status, provenService);
      if (!mayWrite(caller)) return response;
      const facts = {
        functionName,
        caller,
        durationMs: Date.now() - started,
        httpStatus: response.status,
      };
      // Copied before the response leaves; read afterwards, with the write.
      const answer = failedAnswer(response, caller);
      record(
        answer
          ? statedReason(answer).then((reason) =>
              buildInvocationRow({ ...facts, reason }),
            )
          : buildInvocationRow(facts),
      );
      return response;
    } catch (error) {
      if (mayWrite(caller))
        record(
          buildInvocationRow({
            functionName,
            caller,
            durationMs: Date.now() - started,
            thrown: error,
          }),
        );
      throw error;
    }
  };
}
