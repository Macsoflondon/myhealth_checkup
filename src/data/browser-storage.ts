/**
 * Everything this website keeps on a visitor's device. The cookie page renders
 * this list. src/lib/ci/__tests__/legal-pages.test.ts reads the code that
 * sets each item and fails when one is missing here or is set no longer.
 */
export interface BrowserStorageItem {
  /** The name as it stands in the browser. "<account>" stands for an id. */
  name: string;
  kind: "Cookie" | "Local storage" | "Session storage";
  purpose: string;
  /** When it is set. */
  when: string;
  /** The file that sets it, for the guard. Not shown. */
  setBy: string;
}

export interface BrowserStorageGroup {
  title: string;
  intro: string;
  items: readonly BrowserStorageItem[];
}

export const BROWSER_STORAGE: readonly BrowserStorageGroup[] = [
  {
    title: "To make the website work",
    intro:
      "These keep your choices and help a page load. They do not wait for your answer to the cookie banner.",
    items: [
      {
        name: "CookieConsent",
        kind: "Cookie",
        purpose: "Keeps your answer to the cookie banner. Cookiebot sets it.",
        when: "When you answer the banner",
        setBy: "src/lib/consent.ts",
      },
      {
        name: "mhc:compare:v3",
        kind: "Local storage",
        purpose: "Keeps the tests you pick to compare.",
        when: "When you add a test to your comparison",
        setBy: "src/stores/compareStore.ts",
      },
      {
        name: "mhc-assistant-messages",
        kind: "Local storage",
        purpose:
          "Keeps your chat with the site assistant. Choose “New conversation” to clear it.",
        when: "When you use the site assistant",
        setBy: "src/components/assistant/site-assistant-panel.tsx",
      },
      {
        name: "i18nextLng",
        kind: "Local storage",
        purpose: "Keeps your language.",
        when: "When you open the website",
        setBy: "src/i18n/config.ts",
      },
      {
        name: "mhc:i18n:cache:v1",
        kind: "Local storage",
        purpose:
          "Keeps translated page text, so the next page shows it sooner.",
        when: "When we translate a page for you",
        setBy: "src/components/i18n/AutoTranslatePage.tsx",
      },
      {
        name: "tsr-scroll-restoration-v1_3",
        kind: "Session storage",
        purpose: "Returns you to your place on a page when you go back.",
        when: "When you move between pages",
        setBy: "src/router.tsx",
      },
      {
        name: "mhc:stale-asset-retry",
        kind: "Session storage",
        purpose: "Stops a page from reloading again and again.",
        when: "When a file of the page is missing",
        setBy: "src/lib/stale-asset-guard.ts",
      },
      {
        name: "mhc:stale-asset-tried",
        kind: "Session storage",
        purpose: "Lists the missing files we have already tried again.",
        when: "When a file of the page is missing",
        setBy: "src/lib/stale-asset-guard.ts",
      },
      {
        name: "__lovable_chunk_reloaded__",
        kind: "Session storage",
        purpose: "Stops a page from reloading again and again.",
        when: "When a part of the page does not load",
        setBy: "src/lib/lazyWithRetry.ts",
      },
    ],
  },
  {
    title: "To measure page speed",
    intro:
      "We measure how fast pages load. This does not wait for your answer to the cookie banner.",
    items: [
      {
        name: "mhc.rum.session",
        kind: "Session storage",
        purpose:
          "A random code that groups the speed measurements of one browser tab.",
        when: "When you open the website",
        setBy: "src/lib/webVitals.ts",
      },
    ],
  },
  {
    title: "To count use of the test finder and booking links",
    intro: "We set this only if you accept statistics cookies.",
    items: [
      {
        name: "mhc_session_id",
        kind: "Session storage",
        purpose:
          "A random code that groups what you do in the test finder and the booking links you open from a test card.",
        when: "When you use the test finder or a booking link, after you accept",
        setBy: "src/lib/funnelTracking.ts",
      },
    ],
  },
  {
    title: "To keep an account signed in",
    intro:
      "Member accounts are not open yet. These apply to people who have an account.",
    items: [
      {
        name: "sb-clvuioagsgfadynuvodj-auth-token",
        kind: "Local storage",
        purpose: "Keeps you signed in.",
        when: "When you sign in",
        setBy: "src/integrations/supabase/client.ts",
      },
      {
        name: "mhc.session.startedAt",
        kind: "Local storage",
        purpose: "The time you signed in, so that we can end a long session.",
        when: "When you sign in",
        setBy: "src/hooks/useIdleSessionTimeout.ts",
      },
      {
        name: "mhc.session.lastActivity",
        kind: "Local storage",
        purpose:
          "The time you last did something, so that we can sign you out when you stop.",
        when: "While you are signed in",
        setBy: "src/hooks/useIdleSessionTimeout.ts",
      },
      {
        name: "rememberedEmail",
        kind: "Local storage",
        purpose: "Fills in your email address the next time you sign in.",
        when: "When you sign in and choose “Remember me”",
        setBy: "src/pages/Auth.tsx",
      },
      {
        name: "myhealthcheckup-favorite-order-<account>",
        kind: "Local storage",
        purpose: "Keeps the order of your saved tests until you sign out.",
        when: "When you move a saved test",
        setBy: "src/services/UserPreferencesService.ts",
      },
      {
        name: "myhealthcheckup-order-sort-<account>",
        kind: "Local storage",
        purpose: "Keeps the order of your bookings until you sign out.",
        when: "When you move a booking",
        setBy: "src/services/UserPreferencesService.ts",
      },
    ],
  },
];

/** Set on Crux Control alone, which no visitor can open. Not on the page. */
export const ADMIN_STORAGE: readonly { name: string; setBy: string }[] = [
  { name: "mhc-os-range", setBy: "src/hooks/os/useOs.ts" },
];
