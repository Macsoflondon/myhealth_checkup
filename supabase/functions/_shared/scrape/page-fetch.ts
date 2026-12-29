// One polite page read for the syncs that visit product pages: an honest
// name, one attempt, and a time limit so a page that hangs cannot take the
// whole run with it.

export interface FetchedPage {
  /** 0 when the request failed or timed out. */
  status: number;
  /** Empty unless the page answered 200 to 299. */
  text: string;
  finalUrl: string;
}

const TIMEOUT_MS = 15_000;

export async function fetchPage(
  url: string,
  userAgent: string,
): Promise<FetchedPage> {
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": userAgent },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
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
}

/** 404 and 410 are answers: the page does not exist. */
export const isGone = (status: number): boolean =>
  status === 404 || status === 410;
