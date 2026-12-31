// Direct HTTP check of one product URL.
//
// Only a definite answer marks a link broken: HTTP 404 or 410 to a GET request,
// or a redirect away from the product page. Everything else that is not a success (5xx,
// bot blocks, timeouts, network errors, repeated 429) is inconclusive: no
// alert is raised and url_verified is left as it was.
import { answerInWords } from "../_shared/answer-words.ts";
import { productRedirectIssue } from "../_shared/scrape/product-url.ts";

export const TIMEOUT_MS = 8000;
const RETRY_AFTER_CAP_MS = 5000;
const RATE_LIMIT_FALLBACK_WAIT_MS = 2000;

export interface CheckResult {
  ok: boolean;
  httpStatus?: number;
  issue?: string;
  /** True if this request saw a 429 (even if the single retry recovered). */
  hit429?: boolean;
  /** True if the provider was still rate limiting after the 429 retry —
   *  the URL state is unknown, NOT broken. */
  rateLimited?: boolean;
  /** True when the check gave no definite answer. */
  inconclusive?: boolean;
}

// Providers (medichecks, clinilabs) reject bare/Deno requests as bot traffic.
// Reuse the same UA the provider scrapers already send.
export const REQUEST_HEADERS: Record<string, string> = {
  "User-Agent":
    "myhealthcheckup-comparison-bot/1.0 (+https://myhealthcheckup.co.uk)",
  Accept: "text/html,*/*",
};

export const sleep = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

export function retryAfterMs(headers: Headers): number {
  const raw = headers.get("Retry-After");
  if (!raw) return RATE_LIMIT_FALLBACK_WAIT_MS;
  const seconds = Number(raw);
  if (!Number.isFinite(seconds) || seconds < 0)
    return RATE_LIMIT_FALLBACK_WAIT_MS;
  return Math.min(seconds * 1000, RETRY_AFTER_CAP_MS);
}

/** Turns the final response of a check into its outcome. */
export function classifyResponse(
  requestedUrl: string,
  status: number,
  finalUrl: string,
  hit429: boolean,
): CheckResult {
  if (status === 429)
    return {
      ok: false,
      httpStatus: 429,
      issue: `the page ${answerInWords(status)}`,
      hit429,
      rateLimited: true,
    };
  if (status === 404 || status === 410)
    return {
      ok: false,
      httpStatus: status,
      issue: `the page ${answerInWords(status)}`,
      hit429,
    };
  if (status < 200 || status > 299)
    return {
      ok: false,
      httpStatus: status,
      issue: `the page ${answerInWords(status)}`,
      hit429,
      inconclusive: true,
    };
  const redirectIssue = productRedirectIssue(requestedUrl, finalUrl);
  if (redirectIssue)
    return { ok: false, httpStatus: status, issue: redirectIssue, hit429 };
  return { ok: true, httpStatus: status, hit429 };
}

export async function checkUrl(
  url: string,
  fetchFn: typeof fetch = fetch,
  wait: (ms: number) => Promise<unknown> = sleep,
): Promise<CheckResult> {
  try {
    let res = await fetchFn(url, {
      method: "HEAD",
      headers: REQUEST_HEADERS,
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // Many hosts reject or mishandle HEAD, some with a 404, so anything but a
    // success is asked again with a ranged GET. That answer decides.
    if (!res.ok) {
      res = await fetchFn(url, {
        method: "GET",
        headers: { ...REQUEST_HEADERS, Range: "bytes=0-0" },
        redirect: "follow",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    }
    // Provider rate limiting: retry exactly once after the Retry-After delay.
    let hit429 = false;
    if (res.status === 429) {
      hit429 = true;
      await wait(retryAfterMs(res.headers));
      res = await fetchFn(url, {
        method: "GET",
        headers: { ...REQUEST_HEADERS, Range: "bytes=0-0" },
        redirect: "follow",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    }
    return classifyResponse(url, res.status, res.url || url, hit429);
  } catch {
    // Timeout or network failure: the link's state is unknown.
    return { ok: false, issue: "request failed", inconclusive: true };
  }
}
