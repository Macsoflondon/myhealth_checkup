/**
 * Everything the site keeps in a visitor's browser. The cookie policy shows
 * this list, and policy-pages.test.tsx fails when the code stores a key that is
 * not in it, or when an entry here is stored nowhere. Checked against the live
 * site on 02/01/2027 with a fresh browser. legal-pages.test.ts checks the names
 * a library writes, and that each statistics item waits for the banner.
 */
export type StorageCategory = "necessary" | "asked-for" | "analytics";

export interface StoredItem {
  /** The name a visitor sees in the browser's developer tools. */
  readonly name: string;
  readonly kind: "Cookie" | "Local storage" | "Session storage";
  readonly setBy: string;
  readonly purpose: string;
  readonly lasts: string;
  readonly category: StorageCategory;
  /** Set by a server or another company's script, so no file here names it. */
  readonly external?: true;
}

const US = "YourHealth Checkup";
const TAB = "Until you close the tab";
const CLEARED = "Until you clear it";

export const STORED_ITEMS: readonly StoredItem[] = [
  {
    name: "__dpl",
    kind: "Cookie",
    setBy: "Lovable, our hosting company",
    purpose: "Keeps every page you load on the same version of the site.",
    lasts: "24 hours",
    category: "necessary",
    external: true,
  },
  {
    name: "__cf_bm",
    kind: "Cookie",
    setBy: "Cloudflare, for our hosting company",
    purpose: "Tells people from bots, to protect the site from attacks.",
    lasts: "30 minutes",
    category: "necessary",
    external: true,
  },
  {
    name: "CookieConsent",
    kind: "Cookie",
    setBy: "Cookiebot, our cookie banner",
    purpose: "Remembers your answer to the cookie banner.",
    lasts: "12 months from your answer",
    category: "necessary",
    external: true,
  },
  {
    name: "tsr-scroll-restoration-v1_3",
    kind: "Session storage",
    setBy: US,
    purpose: "Returns you to the same place when you go back to a page.",
    lasts: TAB,
    category: "necessary",
    external: true,
  },
  {
    name: "mhc:stale-asset-retry",
    kind: "Session storage",
    setBy: US,
    purpose: "Stops a page from reloading again and again after an update.",
    lasts: TAB,
    category: "necessary",
  },
  {
    name: "mhc:stale-asset-tried",
    kind: "Session storage",
    setBy: US,
    purpose: "Notes which files already failed to load, for the same reason.",
    lasts: TAB,
    category: "necessary",
  },
  {
    name: "__lovable_chunk_reloaded__",
    kind: "Session storage",
    setBy: US,
    purpose: "Notes that the page already reloaded once after an update.",
    lasts: TAB,
    category: "necessary",
  },
  {
    name: "sb-clvuioagsgfadynuvodj-auth-token",
    kind: "Local storage",
    setBy: "Supabase, our sign-in service",
    purpose: "Keeps you signed in. Set only when you sign in.",
    lasts: "Until you sign out",
    category: "necessary",
    external: true,
  },
  {
    name: "mhc.session.startedAt",
    kind: "Local storage",
    setBy: US,
    purpose: "Signs you out after a set time. Set only when you sign in.",
    lasts: "Until you sign out",
    category: "necessary",
  },
  {
    name: "mhc.session.lastActivity",
    kind: "Local storage",
    setBy: US,
    purpose:
      "Signs you out when you stop using the site. Set only when you sign in.",
    lasts: "Until you sign out",
    category: "necessary",
  },
  {
    name: "mhc:compare:v3",
    kind: "Local storage",
    setBy: US,
    purpose: "Keeps the tests you add to a comparison.",
    lasts: CLEARED,
    category: "asked-for",
  },
  {
    name: "mhc-assistant-messages",
    kind: "Local storage",
    setBy: US,
    purpose: "Keeps your chat with the site assistant on your device.",
    lasts: "Until you choose “New conversation”",
    category: "asked-for",
  },
  {
    name: "mhc:language",
    kind: "Local storage",
    setBy: US,
    purpose: "Remembers a language you pick in the language menu.",
    lasts: CLEARED,
    category: "asked-for",
  },
  {
    name: "mhc:i18n:cache:v1",
    kind: "Local storage",
    setBy: US,
    purpose:
      "Keeps translated page text when you are signed in and use another language.",
    lasts: CLEARED,
    category: "asked-for",
  },
  {
    name: "myhealthcheckup-…",
    kind: "Local storage",
    setBy: US,
    purpose: "Keeps the order of your saved lists when you are signed in.",
    lasts: CLEARED,
    category: "asked-for",
  },
  {
    name: "mhc-os-range",
    kind: "Session storage",
    setBy: US,
    purpose: "Remembers the dates an administrator picks in our admin area.",
    lasts: TAB,
    category: "asked-for",
  },
  {
    name: "mhc_session_id",
    kind: "Session storage",
    setBy: US,
    purpose: "Links the steps of one visit to the test finder.",
    lasts: TAB,
    category: "analytics",
  },
  {
    name: "mhc.rum.session",
    kind: "Session storage",
    setBy: US,
    purpose: "Groups page speed measurements from one visit.",
    lasts: TAB,
    category: "analytics",
  },
];

/**
 * Keys in code that no visitor can reach: src/pages/Auth.tsx has no route while
 * registration is closed. Move them into the list above when it gets one.
 */
export const UNREACHABLE_KEYS: readonly string[] = ["rememberedEmail"];
