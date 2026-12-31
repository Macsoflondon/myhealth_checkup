// Polite page reads for the syncs that visit product pages: an honest name,
// the provider's robots.txt respected, one attempt, and a time limit so a page
// that hangs cannot take the whole run with it.
import { robotsGate } from "./robots.ts";
import { ROBOTS_REFUSED } from "./run-outcome.ts";

export interface FetchedPage {
  /** 0 when the request failed or timed out, ROBOTS_REFUSED when none was sent. */
  status: number;
  /** Empty unless the page answered 200 to 299. */
  text: string;
  finalUrl: string;
}

const TIMEOUT_MS = 15_000;

/** Reads pages for one run. Each host's robots.txt is read once, first. */
export function pageReader(
  userAgent: string,
  options: { timeoutMs?: number; accept?: string } = {},
): (url: string) => Promise<FetchedPage> {
  const allowed = robotsGate(userAgent);
  return async (url) => {
    if (!(await allowed(url)))
      return { status: ROBOTS_REFUSED, text: "", finalUrl: url };
    try {
      const response = await fetch(url, {
        headers: {
          "User-Agent": userAgent,
          ...(options.accept ? { Accept: options.accept } : {}),
        },
        signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
      });
      if (!response.ok) {
        console.warn(`[page] HTTP ${response.status}: ${url}`);
        await response.body?.cancel();
        return {
          status: response.status,
          text: "",
          finalUrl: response.url || url,
        };
      }
      return {
        status: response.status,
        text: await response.text(),
        finalUrl: response.url || url,
      };
    } catch {
      return { status: 0, text: "", finalUrl: url };
    }
  };
}

/** 404 and 410 are answers: the page does not exist. */
export const isGone = (status: number): boolean =>
  status === 404 || status === 410;
