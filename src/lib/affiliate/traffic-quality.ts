import { isSitePage } from "./site-pages";

/**
 * Labels outbound clicks that are probably not a person, at ingest time.
 * The endpoint reads the user agent here and discards it; only the label is
 * stored (affiliate_clicks.traffic_flag). Flagged clicks stay in the table
 * and in the dashboard's raw totals, but not in qualified clicks.
 */

/**
 * offsite: the click did not come from one of our pages (cameFromOurPages).
 * burst: the address passed AFFILIATE_CLICKS_PER_WINDOW in the window.
 */
export type TrafficFlag = "headless" | "bot" | "offsite" | "burst";

const SITE_HOST = "myhealthcheckup.co.uk";

function isOurOrigin(origin: string, requestUrl: string): boolean {
  try {
    const { host, protocol } = new URL(origin);
    return (
      host === new URL(requestUrl).host ||
      (protocol === "https:" &&
        (host === SITE_HOST || host.endsWith(`.${SITE_HOST}`)))
    );
  } catch {
    return false;
  }
}

/**
 * False when the page is not a page of the site, or the browser says another
 * website sent the click. A browser names the origin on every POST, so a POST
 * without one is a script. A GET without the browser's own header proves
 * nothing (older browsers send none) and passes. A script can forge all of
 * this: the limits are what bound it.
 */
export function cameFromOurPages(
  request: Request,
  sourcePage: string,
): boolean {
  if (!isSitePage(sourcePage)) return false;
  if (request.method === "POST")
    return isOurOrigin(request.headers.get("origin") ?? "", request.url);
  return request.headers.get("sec-fetch-site") !== "cross-site";
}

const HEADLESS_UA =
  /HeadlessChrome|Playwright|Puppeteer|PhantomJS|Lighthouse|Selenium|webdriver|Cypress/i;

// "bot" only as a whole word or as a crawler name before "/", so handset
// names such as "CUBOT X30" are not caught.
const BOT_UA =
  /(?:^|[^a-z])bot(?:[^a-z]|$)|[a-z]bot\/|crawler|spider|crawling|slurp|facebookexternalhit|embedly|curl\/|wget\/|python-requests|go-http-client|node-fetch|axios\/|okhttp/i;

export function classifyTraffic(
  userAgent: string | null | undefined,
  signals: { fromOurPages: boolean; overAddressLimit: boolean },
): TrafficFlag | null {
  const ua = (userAgent ?? "").trim();
  if (HEADLESS_UA.test(ua)) return "headless";
  // Browsers always send a user agent; an empty one is a script.
  if (ua === "" || BOT_UA.test(ua)) return "bot";
  if (!signals.fromOurPages) return "offsite";
  if (signals.overAddressLimit) return "burst";
  return null;
}
