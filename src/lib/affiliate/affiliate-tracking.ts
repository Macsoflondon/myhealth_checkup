import {
  AFFILIATE_PROVIDERS,
  providerForHost,
  type AffiliateProviderConfig,
} from "./affiliate-config";

/**
 * Affiliate click tracking for outbound provider links.
 * - A fresh random click_id per click; nothing is written to cookies or
 *   any browser storage.
 * - The click_id is appended as the provider's sub-ID parameter when one is
 *   configured; otherwise the URL is left as it is.
 * - Logging is fire-and-forget and can never stop the link from opening.
 */

export const AFFILIATE_PLACEMENTS = [
  "card",
  "detail",
  "comparison",
  "quiz",
  "provider_page",
] as const;
export type AffiliatePlacement = (typeof AFFILIATE_PLACEMENTS)[number];

export const AFFILIATE_CLICK_ENDPOINT = "/api/public/affiliate-click";

const TEST_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AffiliateClickPayload = {
  click_id: string;
  provider_id: string;
  test_id: string | null;
  source_page: string;
  placement: AffiliatePlacement;
  destination_host: string;
};

export function isAffiliatePlacement(v: unknown): v is AffiliatePlacement {
  return (
    typeof v === "string" &&
    (AFFILIATE_PLACEMENTS as readonly string[]).includes(v)
  );
}

/** Route only: strips query string and fragment, caps the length. */
export function sanitiseSourcePage(pathname: string): string {
  const path = pathname.split(/[?#]/)[0] || "/";
  const withSlash = path.startsWith("/") ? path : `/${path}`;
  return withSlash.slice(0, 300);
}

/** Best guess when the link carries no explicit placement. */
export function inferPlacement(pathname: string): AffiliatePlacement {
  const p = pathname.toLowerCase();
  if (
    /^\/(quiz|find-test|assisted-test-finder|test-finder\/recommendations|recommendations)/.test(
      p,
    )
  )
    return "quiz";
  if (/^\/(compare|test-finder\/compare|comparison)/.test(p))
    return "comparison";
  if (/^\/provider\/[^/]+\/tests\/[^/]+/.test(p)) return "detail";
  if (/^\/providers?\/[^/]+\/?$/.test(p)) return "provider_page";
  return "card";
}

/** Appends click_id under the provider's sub-ID parameter, if configured. */
export function appendClickId(
  href: string,
  providerId: string,
  clickId: string,
  providers: Readonly<
    Record<string, AffiliateProviderConfig>
  > = AFFILIATE_PROVIDERS,
): string {
  const param = providers[providerId]?.subIdParam;
  if (!param) return href;
  try {
    const url = new URL(href);
    url.searchParams.set(param, clickId);
    return url.toString();
  } catch {
    return href;
  }
}

/**
 * Adds the provider's referral parameter (if configured) without changing
 * the path, so the visitor still lands on the specific test page. An
 * existing value for the same parameter is left alone.
 */
export function appendReferral(
  href: string,
  providerId: string,
  providers: Readonly<
    Record<string, AffiliateProviderConfig>
  > = AFFILIATE_PROVIDERS,
): string {
  const ref = providers[providerId]?.referral;
  if (!ref) return href;
  try {
    const url = new URL(href);
    if (url.protocol !== "https:" && url.protocol !== "http:") return href;
    if (!url.searchParams.has(ref.param))
      url.searchParams.set(ref.param, ref.value);
    return url.toString();
  } catch {
    return href;
  }
}

/** Full outbound URL: referral parameter plus sub-ID click id. */
export function buildAffiliateUrl(
  href: string,
  providerId: string,
  clickId: string,
  providers: Readonly<
    Record<string, AffiliateProviderConfig>
  > = AFFILIATE_PROVIDERS,
): string {
  return appendClickId(
    appendReferral(href, providerId, providers),
    providerId,
    clickId,
    providers,
  );
}

export function newClickId(): string {
  return crypto.randomUUID();
}

/** Sends the click without blocking navigation. Never throws. */
function sendAffiliateClick(payload: AffiliateClickPayload): void {
  try {
    const body = JSON.stringify(payload);
    if (typeof navigator !== "undefined" && navigator.sendBeacon) {
      const blob = new Blob([body], { type: "application/json" });
      if (navigator.sendBeacon(AFFILIATE_CLICK_ENDPOINT, blob)) return;
    }
    void fetch(AFFILIATE_CLICK_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      keepalive: true,
      credentials: "omit",
    }).catch(() => undefined);
  } catch {
    // Logging must never affect the click.
  }
}

/** Links whose address a click rewrote: the page's own address, and ours. */
const rewritten = new WeakMap<
  HTMLAnchorElement,
  { original: string; href: string }
>();

/**
 * Handles one click on an anchor. Rewrites its href in place (the browser
 * then opens it exactly as before) and logs the click.
 * Returns the payload sent, or null when the link is not a provider link.
 */
export function handleAffiliateAnchorClick(
  anchor: HTMLAnchorElement,
  pathname: string,
  send: (p: AffiliateClickPayload) => void = sendAffiliateClick,
): AffiliateClickPayload | null {
  try {
    // Keep the untouched URL so repeat clicks don't stack parameters. It holds
    // only while the link still has the address we gave it: a page that shows
    // another test in the same link has since written that test's address.
    const kept = rewritten.get(anchor);
    const original = kept?.href === anchor.href ? kept.original : anchor.href;
    let url: URL;
    try {
      url = new URL(original);
    } catch {
      return null;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    const providerId =
      anchor.closest<HTMLElement>("[data-affiliate-provider]")?.dataset
        .affiliateProvider ?? providerForHost(url.hostname);
    if (!providerId) return null;

    const rewrite = (href: string): void => {
      anchor.href = href;
      rewritten.set(anchor, { original, href: anchor.href });
    };
    const declared = anchor.closest<HTMLElement>("[data-affiliate-placement]")
      ?.dataset.affiliatePlacement;
    const placement = isAffiliatePlacement(declared)
      ? declared
      : inferPlacement(pathname);
    const declaredTest =
      anchor.closest<HTMLElement>("[data-affiliate-test-id]")?.dataset
        .affiliateTestId ?? null;
    // Only a catalogue id is sent: the endpoint refuses a click that names
    // anything else, and the click would then not be counted at all.
    const testIdAttr =
      declaredTest && TEST_UUID_RE.test(declaredTest) ? declaredTest : null;
    // A link that already holds the whole address the visitor must reach (the
    // test page's booking link, with its campaign fields) opens as it is.
    const keepsItsAddress =
      anchor.closest<HTMLElement>("[data-affiliate-direct]") !== null;
    const clickId = newClickId();
    // Other catalogue tests go through the server redirect, which records the
    // click and sends the visitor to the catalogue's verified URL.
    if (testIdAttr && !keepsItsAddress) {
      const q = new URLSearchParams({
        test: testIdAttr,
        pl: placement,
        src: sanitiseSourcePage(pathname),
      });
      rewrite(`${AFFILIATE_CLICK_ENDPOINT}?${q.toString()}`);
      return {
        click_id: clickId,
        provider_id: providerId,
        test_id: testIdAttr,
        source_page: sanitiseSourcePage(pathname),
        placement,
        destination_host: url.hostname.toLowerCase(),
      };
    }
    rewrite(buildAffiliateUrl(original, providerId, clickId));
    const payload: AffiliateClickPayload = {
      click_id: clickId,
      provider_id: providerId,
      test_id: testIdAttr,
      source_page: sanitiseSourcePage(pathname),
      placement,
      destination_host: url.hostname.toLowerCase(),
    };
    send(payload);
    return payload;
  } catch {
    return null;
  }
}

/** Installs one delegated listener covering every outbound provider link. */
export function installAffiliateClickTracking(
  doc: Document = document,
): () => void {
  const listener = (event: MouseEvent): void => {
    // Left click and middle click open the link; ignore right click.
    if (event.button !== 0 && event.button !== 1) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const anchor = target.closest("a[href]");
    if (!(anchor instanceof HTMLAnchorElement)) return;
    handleAffiliateAnchorClick(anchor, doc.location.pathname);
  };
  doc.addEventListener("click", listener, true);
  doc.addEventListener("auxclick", listener, true);
  return () => {
    doc.removeEventListener("click", listener, true);
    doc.removeEventListener("auxclick", listener, true);
  };
}

/**
 * For buttons that open a provider URL with window.open (no anchor):
 * applies referral/sub-ID attribution, logs the click and opens the link.
 */
export function openAffiliateUrl(
  href: string,
  options: { placement?: AffiliatePlacement; testId?: string | null } = {},
): void {
  let target = href;
  try {
    const a = document.createElement("a");
    a.href = href;
    if (options.placement) a.dataset.affiliatePlacement = options.placement;
    if (options.testId) a.dataset.affiliateTestId = options.testId;
    if (handleAffiliateAnchorClick(a, window.location.pathname))
      target = a.href;
  } catch {
    target = href;
  }
  window.open(target, "_blank", "noopener,noreferrer");
}
