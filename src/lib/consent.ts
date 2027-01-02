/**
 * Consent helpers — read the live Cookiebot consent state.
 * Used by analytics, marketing, and affiliate-tracking helpers to gate
 * behaviour on the visitor's explicit GDPR consent (UK GDPR / DPA 2018).
 *
 * Cookiebot category mapping:
 *   necessary  → Cookiebot.consent.necessary   (always true once answered)
 *   functional → Cookiebot.consent.preferences
 *   analytics  → Cookiebot.consent.statistics
 *   marketing  → Cookiebot.consent.marketing
 *
 * Before the visitor answers the banner (or if Cookiebot has not loaded),
 * every optional category reports false — deny by default.
 */

import { isTrackingFreePath } from "@/lib/security-headers";
import { hasStoredSession, isSessionKey } from "@/lib/stored-session";

export type ConsentCategory =
  "necessary" | "analytics" | "marketing" | "functional";

interface CookiePreferences {
  necessary: boolean;
  analytics: boolean;
  marketing: boolean;
  functional: boolean;
}

interface CookiebotConsentState {
  necessary?: boolean;
  preferences?: boolean;
  statistics?: boolean;
  marketing?: boolean;
}

interface CookiebotGlobal {
  consent?: CookiebotConsentState;
  /** Opens the banner again so the visitor can change or withdraw a choice. */
  renew?: () => void;
}

declare global {
  interface Window {
    Cookiebot?: CookiebotGlobal;
  }
}

const DEFAULT_PREFS: CookiePreferences = {
  necessary: true,
  analytics: false,
  marketing: false,
  functional: false,
};

function getConsent(): CookiePreferences {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  const consent = window.Cookiebot?.consent;
  if (!consent) return DEFAULT_PREFS;
  return {
    necessary: consent.necessary !== false,
    analytics: consent.statistics === true,
    marketing: consent.marketing === true,
    functional: consent.preferences === true,
  };
}

export function hasConsent(category: ConsentCategory): boolean {
  return getConsent()[category] === true;
}

/**
 * Runs `start` once the visitor has accepted the category: at once when they
 * already have, otherwise when the banner reports it. Nothing runs before.
 * Returns a cleanup function.
 */
export function onConsent(
  category: ConsentCategory,
  start: () => void,
): () => void {
  if (typeof window === "undefined") return () => undefined;
  const events = ["CookiebotOnConsentReady", "CookiebotOnAccept"] as const;
  const stop = () => {
    for (const name of events) window.removeEventListener(name, check);
  };
  const check = () => {
    if (!hasConsent(category)) return;
    stop();
    start();
  };
  for (const name of events) window.addEventListener(name, check);
  check();
  return stop;
}

/**
 * Opens the cookie settings. Resolves false when they did not appear, so the
 * page can say so instead of leaving a button that does nothing.
 */
export async function openCookieSettings(): Promise<boolean> {
  const cookiebot = window.Cookiebot;
  if (!cookiebot?.renew) return false;
  cookiebot.renew();
  await new Promise((resolve) => window.setTimeout(resolve, 1500));
  const dialog = document.getElementById("CybotCookiebotDialog");
  return dialog !== null && dialog.getBoundingClientRect().height > 0;
}

/**
 * First script in the page head. Says "denied" for every optional signal, in
 * every country, before any other script runs. Lovable's visit counter reads
 * this and holds back clicks and other actions; Cookiebot pushes the update
 * when the visitor answers the banner.
 */
export const CONSENT_DEFAULTS_SCRIPT = `window.dataLayer=window.dataLayer||[];(function(){window.dataLayer.push(arguments)})("consent","default",{analytics_storage:"denied",ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied",functionality_storage:"denied",personalization_storage:"denied",wait_for_update:500});`;

const COOKIEBOT_CBID = "8a435b14-6f4f-4015-93f4-f2ffe5d6f9ff";
export const COOKIEBOT_SCRIPT_ID = "Cookiebot";
const COOKIEBOT_SRC = "https://consent.cookiebot.com/uc.js";

/**
 * Whether a third-party script may be added to this page. Never on an admin
 * or account page, and never on any page while a session is in this browser's
 * storage: the script could read the session's tokens and act as that person.
 * Every loader of a third-party script asks this at the moment it adds one
 * (guard: src/lib/ci/__tests__/third-party-scripts.test.ts).
 */
export function mayLoadThirdPartyScript(pathname: string): boolean {
  return (
    !isTrackingFreePath(pathname) &&
    !hasStoredSession() &&
    // A sign-in or reset link that lands here carries the tokens in the
    // address until the client has stored them.
    !/[#&]access_token=/.test(window.location.hash)
  );
}

/**
 * Loads this tab afresh when someone signs in from another tab while the
 * consent script is running here. The new document loads without it. Returns
 * a cleanup function for the calling effect.
 */
export function leaveThirdPartyScriptsOnSignIn(
  reload: () => void = () => window.location.reload(),
): () => void {
  if (typeof window === "undefined") return () => undefined;
  const onStorage = (event: StorageEvent) => {
    if (
      isSessionKey(event.key) &&
      event.newValue &&
      document.getElementById(COOKIEBOT_SCRIPT_ID)
    )
      reload();
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

/*
 * How the Cookiebot banner script is loaded, after React has hydrated.
 *
 * It must not run from the server-rendered <head>:
 *  - uc.js inserts its dialog as the first child of <body>. If that happens
 *    before hydration, React finds the dialog where it expects #app-root,
 *    throws hydration error #418 and re-renders the whole page on the client.
 *  - Auto-blocking mode needs the script synchronous in <head>, where it held
 *    up first paint by about 1.6s on mobile.
 *
 * Manual blocking mode loses nothing: the app loads no third-party tags, and
 * every optional tracker checks hasConsent() above, which denies by default
 * until uc.js has loaded and the visitor has answered the banner.
 */
/**
 * Load the banner at the browser's first idle moment after hydration, and
 * within 2 s at the latest, so uc.js (about 38 KB and 120-140 ms of main
 * thread on a mid-range phone) does not run in the middle of hydration.
 * Returns a cleanup function for the calling effect.
 */
export function loadCookiebotWhenIdle(): () => void {
  if (typeof window === "undefined") return () => undefined;
  const idleWindow = window as Window & {
    requestIdleCallback?: (
      cb: () => void,
      opts?: { timeout: number },
    ) => number;
    cancelIdleCallback?: (handle: number) => void;
  };
  if (idleWindow.requestIdleCallback) {
    const handle = idleWindow.requestIdleCallback(() => loadCookiebot(), {
      timeout: 2000,
    });
    return () => idleWindow.cancelIdleCallback?.(handle);
  }
  const timer = window.setTimeout(loadCookiebot, 300);
  return () => window.clearTimeout(timer);
}

function loadCookiebot(): void {
  if (typeof document === "undefined") return;
  // Asked here, not when the load was scheduled: a sign-in can come between.
  if (!mayLoadThirdPartyScript(window.location.pathname)) return;
  if (document.getElementById(COOKIEBOT_SCRIPT_ID)) return;
  const script = document.createElement("script");
  script.id = COOKIEBOT_SCRIPT_ID;
  script.src = COOKIEBOT_SRC;
  script.async = true;
  // Same nonce as the page's scripts, so the CSP trusts uc.js directly.
  const nonce =
    document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce;
  if (nonce) script.nonce = nonce;
  script.setAttribute("data-cbid", COOKIEBOT_CBID);
  script.setAttribute("data-blockingmode", "manual");
  document.head.appendChild(script);
}
