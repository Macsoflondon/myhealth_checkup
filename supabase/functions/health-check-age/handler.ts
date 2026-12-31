import {
  ipRateKey,
  rateLimitHit,
  type RateLimitClient,
} from "../_shared/rate-limit.ts";

/** Calls one address may make in a minute. An uptime service makes one or two. */
export const CALLS_A_MINUTE = 30;
/**
 * The check runs every ten minutes. Older than this it has missed two runs and
 * has stopped: the same limit as Platform health in Crux Control.
 */
export const STOPPED_AFTER_SECONDS = 30 * 60;

export interface HealthAgeDeps {
  client: RateLimitClient;
  secret: string | undefined;
  /** When the newest check ran. Null: none has. Throws when it cannot be read. */
  newestCheck: () => Promise<string | null>;
  now?: () => number;
}

function answer(status: number, body: Record<string, unknown>, head: boolean) {
  return new Response(head ? null : JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      // A stored answer would hide the stop this exists to show.
      "Cache-Control": "no-store",
    },
  });
}

/**
 * How many seconds ago the platform health check last ran, and nothing else: no
 * check, result or name. 200 while it runs. 503 when it has stopped, has never
 * run or cannot be read, so an uptime service needs only the status.
 */
export async function healthCheckAge(
  req: Request,
  deps: HealthAgeDeps,
): Promise<Response> {
  const head = req.method === "HEAD";
  if (!head && req.method !== "GET")
    return answer(405, { error: "Use GET." }, false);

  let allowed = true;
  try {
    allowed = await rateLimitHit(
      deps.client,
      "health-check-age",
      await ipRateKey(req.headers, deps.secret),
      CALLS_A_MINUTE,
    );
  } catch {
    // The read below says whether the database answers. A counter that is down
    // on its own must not read as a stopped health check.
    console.warn("health-check-age: the rate limit could not be counted");
  }
  if (!allowed)
    return answer(429, { error: "Too many requests. Wait a minute." }, head);

  let newest: string | null;
  try {
    newest = await deps.newestCheck();
  } catch {
    return answer(
      503,
      { error: "The age of the newest health check could not be read." },
      head,
    );
  }
  const at = newest === null ? NaN : Date.parse(newest);
  if (Number.isNaN(at))
    return answer(503, { error: "No health check has run." }, head);
  const age_seconds = Math.max(
    0,
    Math.round(((deps.now ?? Date.now)() - at) / 1000),
  );
  return answer(
    age_seconds > STOPPED_AFTER_SECONDS ? 503 : 200,
    { age_seconds },
    head,
  );
}
