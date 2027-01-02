/**
 * The legal pages state facts that the code decides: what the site keeps on a
 * device, which companies a page loads from, how long a record stays. Until
 * 01/01/2027 the cookie page named Google Analytics, advertising networks and
 * payment processors, which the site has never loaded, and the fair trading
 * page promised to follow regulations revoked in April 2025. This guard reads
 * the code beside the pages and fails when the two differ.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STORED_ITEMS } from "@/lib/legal/browser-storage";
import { RETENTION } from "../../../../supabase/functions/_shared/retention-periods";
import { buildContentSecurityPolicy } from "@/lib/security-headers";
import { keysStoredBy, keysWritten, PASSED_IN } from "./helpers/stored-keys";

const files = (dir: string, kind = /\.tsx?$/): string[] =>
  readdirSync(dir, { recursive: true, encoding: "utf8" })
    .map((file) => join(dir, file).replaceAll("\\", "/"))
    .filter(
      (file) =>
        kind.test(file) &&
        !/\.(test|spec)\.|__tests__|_vendor|\.gen\.|src\/test\//.test(file),
    );
const read = (file: string) => readFileSync(file, "utf8");

/** Without comments, tags and line ends, so that a sentence is one string. */
const words = (source: string): string =>
  source
    .replace(/\/\*[\s\S]*?\*\/|(?<![:"'])\/\/.*$/gm, " ")
    .replace(/<\/?[a-z][^>]*>|\{"\s"\}/gi, " ")
    .replace(/&amp;/g, "&")
    .replace(/&(?:apos|rsquo);|\u2019/g, "'")
    .replace(/\s+/g, " ");

const LEGAL_PAGES = [
  "src/components/compliance/PrivacyPolicy.tsx",
  "src/components/compliance/FairTradingPolicy.tsx",
  "src/components/compliance/ModernSlaveryStatement.tsx",
  "src/components/compliance/AffiliateDisclosure.tsx",
  "src/components/compliance/HowWeRank.tsx",
  "src/components/compliance/SupportSLA.tsx",
  "src/components/layout/Footer.tsx",
  "src/lib/legal/browser-storage.ts",
  "src/pages/AboutUsPage.tsx",
  "src/pages/AccessibilityPage.tsx",
  "src/pages/ComplaintsPage.tsx",
  "src/pages/ContactPage.tsx",
  "src/pages/CookiePolicyPage.tsx",
  "src/pages/FAQsPage.tsx",
  "src/pages/LegalPage.tsx",
  "src/pages/MedicalReviewPage.tsx",
  "src/pages/TermsConditionsPage.tsx",
  "src/pages/TrustCentrePage.tsx",
];

const item = (name: string) =>
  STORED_ITEMS.find((entry) => entry.name === name);

/** Ways to keep something on a device that no file here uses. */
const OTHER_STORAGE =
  /document\.cookie\s*=|cookieStore\.set|indexedDB\.open|caches\.open|(?:local|session)Storage\s*(?:\[[^\]]+\]|\.(?!getItem|setItem|removeItem|length|key\b|clear)\w+)\s*=(?!=)/;

const CONSENT_CHECK = /if \(!hasConsent\("analytics"\)\) return/;

// policy-pages.test.tsx holds the list equal to the keys the code writes.
// These tests check what that comparison cannot show.
describe("what the cookie page says we keep on a device", () => {
  const source = files("src");

  it("lists what a library writes for us, under the name it uses", () => {
    const client = read("src/integrations/supabase/client.ts");
    const project = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(client)?.[1];
    expect(item(`sb-${project}-auth-token`)?.external).toBe(true);

    expect(read("src/router.tsx")).toContain("scrollRestoration: true");
    const scroll = STORED_ITEMS.find(({ name }) =>
      name.startsWith("tsr-scroll-restoration"),
    );
    expect(
      read("node_modules/@tanstack/router-core/dist/esm/scroll-restoration.js"),
    ).toContain(`"${scroll?.name}"`);

    // The language detector reads the key and never writes it. Until
    // 02/01/2027 it wrote the browser's language on every visit.
    const i18n = read("src/i18n/config.ts");
    expect(i18n).toContain("lookupLocalStorage: LANGUAGE_KEY");
    expect(i18n).toContain("caches: []");
    const language = /const LANGUAGE_KEY = "([^"]+)"/.exec(i18n)?.[1] ?? "";
    expect(item(language)?.category).toBe("asked-for");
  });

  it("the passed-in keys are the ones in use", () => {
    const timeout = read("src/hooks/useIdleSessionTimeout.ts");
    for (const key of PASSED_IN["src/hooks/useIdleSessionTimeout.ts"]!) {
      expect(timeout).toContain(`"${key}"`);
      expect(item(key)?.category, key).toBe("necessary");
    }
    const used = new Set(
      source
        .filter((file) => !file.endsWith("UserPreferencesService.ts"))
        .flatMap((file) =>
          [
            ...read(file).matchAll(
              /UserPreferencesService\.((?:set|add)\w*)\(/g,
            ),
          ].map((found) => found[1]),
        ),
    );
    expect([...used].sort()).toEqual(["setFavoriteOrder", "setOrderSort"]);
  });

  it("names every key that reaches storage through a parameter", () => {
    const unknown = source.flatMap((file) =>
      keysStoredBy(file, read(file)).filter((key) => key.includes(": ")),
    );
    expect(unknown).toEqual([]);
  });

  it("the code uses no other kind of storage", () => {
    expect(source.filter((file) => OTHER_STORAGE.test(read(file)))).toEqual([]);
  });

  // Until 01/01/2027 a helper pushed events to window.dataLayer and to gtag,
  // Plausible and PostHog if a page had them, with no consent check. No page
  // loads one. The one use left is the first script of each page, which tells
  // the hosting company's visit counter that every optional signal starts as
  // refused.
  it("hands no event to an analytics company's script", () => {
    const hands =
      /\bdataLayer\b|\bgtag\s*\(|\bwindow\.(?:gtag|plausible|posthog|_paq|fbq|clarity|hj)\b/;
    const defaults =
      /export const CONSENT_DEFAULTS_SCRIPT = `([^`]+)`;/.exec(
        read("src/lib/consent.ts"),
      )?.[1] ?? "";
    expect(defaults).toContain('("consent","default",{');
    expect(defaults).not.toContain("granted");
    expect(defaults.match(/_storage:"denied"|ad_\w+:"denied"/g)).toHaveLength(
      6,
    );
    expect(
      source.filter((file) => hands.test(read(file).replace(defaults, ""))),
    ).toEqual([]);
  });

  it("only what says so waits for consent, and all of it does", () => {
    const waits = source
      .filter((file) => CONSENT_CHECK.test(read(file)))
      .sort();
    expect(waits).toEqual([
      "src/lib/funnelTracking.ts",
      "src/lib/webVitals.ts",
    ]);
    // The keys those files write are the list's statistics items, which the
    // page says are stored only after the visitor accepts.
    expect(
      waits.flatMap((file) => keysStoredBy(file, read(file))).sort(),
    ).toEqual(
      STORED_ITEMS.filter(({ category }) => category === "analytics")
        .map(({ name }) => name)
        .sort(),
    );
  });

  // Until 02/01/2027 the page speed code kept a code for the tab in session
  // storage from the first page, before the visitor had answered the banner.
  it("the page speed code measures nothing before the visitor accepts", () => {
    const code = read("src/lib/webVitals.ts");
    // Nothing starts until the banner reports the answer.
    expect(code).toContain(
      'onConsent("analytics", () => void startMeasuring())',
    );
    expect(
      code.match(/\b(?:startMeasuring|sessionHash)\(\)/g)?.length,
      "only the consent callback starts measuring, and only that reads the code",
    ).toBe(4);
    // A visitor can withdraw the choice while the page is open.
    expect(code).toMatch(CONSENT_CHECK);
    // A code left by an earlier visit goes when there is no consent.
    expect(code).toMatch(
      /if \(!hasConsent\("analytics"\)\) \{\s*try \{\s*sessionStorage\.removeItem\(SESSION_KEY\)/,
    );
    expect(keysWritten(code)).toEqual(["mhc.rum.session"]);
  });

  it("sees a key written in each way", () => {
    expect(keysWritten('localStorage.setItem("a", "1")')).toEqual(["a"]);
    expect(
      keysWritten('const K = "b";\nsessionStorage.setItem(\n K,\n v)'),
    ).toEqual(["b"]);
    expect(keysWritten("localStorage.setItem(`x-${id}`, v)")).toEqual(["?"]);
    expect(keysStoredBy("src/a.ts", "localStorage.setItem(key, v)")).toEqual([
      "src/a.ts: unknown key",
    ]);
    for (const line of [
      'document.cookie = "a=1"',
      'localStorage.theme = "dark"',
      'sessionStorage["a"] = "1"',
    ])
      expect(OTHER_STORAGE.test(line), line).toBe(true);
  });
});

/** Companies and kinds of service, with the host a page would load them from. */
const COMPANIES: [RegExp, RegExp][] = [
  [/Google (?:Analytics|Tag Manager|Ads)/i, /google/],
  [/\bPlausible\b|\bPostHog\b|\bMatomo\b/i, /plausible|posthog|matomo/],
  [/\bHotjar\b|\bMicrosoft Clarity\b/i, /hotjar|clarity/],
  [/\b(?:Meta|Facebook|TikTok|LinkedIn) pixel\b/i, /facebook|tiktok|linkedin/],
  [/\bStripe\b|\bPayPal\b|payment processors?/i, /stripe|paypal/],
  [/live chat|\bIntercom\b|\bZendesk\b/i, /intercom|zendesk/],
  [/advertising networks|retargeting|remarketing/i, /doubleclick|adservice/],
  [/social media integration|social sharing/i, /facebook|twitter/],
];
const policy = buildContentSecurityPolicy("myhealthcheckup.co.uk", "/");
/** A sentence that says the site does not use what it names. */
const DENIES = /\b(?:no|not|never|nor|none)\b/i;
/**
 * What a page wrongly says about a company: that the site uses one the
 * security policy keeps out, or does not use one the policy lets in.
 */
const notAllowed = (text: string): string[] =>
  text
    .split(/(?<=[.!?])\s+/)
    .flatMap((sentence) =>
      COMPANIES.flatMap(([name, host]) =>
        name.test(sentence) && DENIES.test(sentence) === host.test(policy)
          ? [name.exec(sentence)![0]]
          : [],
      ),
    );

const CONSENT_BY_USE =
  /by using (?:the|our|this) (?:website|site|service)s?, you (?:agree|consent) to [^.]*cookie/i;

describe("the companies the legal pages name", () => {
  it("are none that the security policy keeps out", () => {
    for (const page of LEGAL_PAGES)
      expect(notAllowed(words(read(page))), page).toEqual([]);
  });

  it("tells a denial from a claim", () => {
    expect(notAllowed("We use Google Analytics to count visits.")).toEqual([
      "Google Analytics",
    ]);
    expect(notAllowed("We load no live chat scripts.")).toEqual([]);
    expect(notAllowed("We use Stripe. We load no advertising.")).toEqual([
      "Stripe",
    ]);
  });

  it("are all those a page runs code from or sends data to", () => {
    const hosts = policy
      .split("; ")
      .filter((part) => /^(?:script|connect|frame|style)-src /.test(part))
      .flatMap((part) => part.match(/(?:https|wss):\/\/[^\s]+/g) ?? [])
      .map((source) => new URL(source).hostname.split(".").at(-2));
    const named: Record<string, string> = {
      cookiebot: "Cookiebot",
      supabase: "Supabase",
    };
    const privacy = words(read("src/components/compliance/PrivacyPolicy.tsx"));
    for (const host of new Set(hosts))
      expect(privacy, `${host} is not on the privacy page`).toContain(
        named[host ?? ""] ?? `the company behind ${host}`,
      );
  });

  it("never turn use of the site into consent to cookies", () => {
    for (const page of LEGAL_PAGES)
      expect(words(read(page)), page).not.toMatch(CONSENT_BY_USE);
  });
});

/**
 * The statements of an SQL file, without comments. A semicolon or two dashes
 * inside quoted text or a function body end nothing. Read character by
 * character: one pattern for it would need a repeat inside a repeat.
 */
export const statements = (sql: string): string[] => {
  const found: string[] = [];
  let now = "";
  let at = 0;
  /** Takes everything up to and with the next `end`, or the rest. */
  const upTo = (end: string, from: number): string => {
    const stop = sql.indexOf(end, from);
    const taken = sql.slice(at, stop < 0 ? sql.length : stop + end.length);
    at += taken.length;
    return taken;
  };
  while (at < sql.length) {
    const two = sql.slice(at, at + 2);
    const dollar =
      sql[at] === "$" ? /^\$\w*\$/.exec(sql.slice(at, at + 64)) : null;
    if (two === "--") {
      upTo("\n", at);
      now += "\n";
    } else if (two === "/*") {
      upTo("*/", at + 2);
      now += " ";
    } else if (sql[at] === "'") now += upTo("'", at + 1);
    else if (dollar) now += upTo(dollar[0], at + dollar[0].length);
    else if (sql[at] === ";") {
      found.push(now.trim());
      now = "";
      at++;
    } else now += sql[at++];
  }
  return [...found, now.trim()].filter(Boolean);
};

/** The newest rule for each table, from migrations given in order. */
const rulesIn = (migrations: readonly string[]): Map<string, number> => {
  const rules = new Map<string, number>();
  for (const sql of migrations)
    for (const statement of statements(sql)) {
      if (!/^insert into public\.audit_retention_policy\b/i.test(statement))
        continue;
      // Older rules name the days before the date column.
      for (const [, table, days] of statement.matchAll(
        /'(\w+)'\s*,\s*(?:'\w+'\s*,\s*)?(\d+)/g,
      ))
        rules.set(table!, Number(days));
    }
  return rules;
};
const migrations = files("supabase/migrations", /\.sql$/)
  .sort()
  .map(read);

describe("how long the legal pages say we keep a record", () => {
  const rules = rulesIn(migrations);

  it("is what the daily job enforces", () => {
    expect(RETENTION.aiRecord).toBe(`${rules.get("ai_operation_logs")} days`);
    expect(RETENTION.pageSpeed).toBe(`${rules.get("web_vitals")} days`);
    expect(RETENTION.securityReports).toBe(`${rules.get("csp_reports")} days`);
    expect(RETENTION.unconfirmedSignUp).toBe(
      `${rules.get("newsletter_subscribers")} days`,
    );
    // The four the privacy policy states for security records.
    expect(RETENTION.functionCalls).toBe(
      `${rules.get("edge_function_logs")} days`,
    );
    expect(RETENTION.protectedCalls).toBe(
      `${rules.get("protected_call_log")} days`,
    );
    expect(RETENTION.roleChanges).toBe(`${rules.get("role_audit_log")} days`);
    expect(RETENTION.auditRecords).toBe(`${rules.get("audit_logs")} days`);
    // 731 days: never short of 24 calendar months.
    expect(rules.get("consumer_complaints")).toBe(731);
    expect(RETENTION.feedbackForm).toBe("24 months");
  });

  it("is what the other jobs and the newsletter enforce", () => {
    const sql = migrations.map((text) => statements(text).join(";\n"));
    const newest = (pattern: RegExp) =>
      sql.flatMap((text) => [...text.matchAll(pattern)]).at(-1)?.[1];
    expect(
      newest(
        /delete from public\.affiliate_clicks where clicked_at < now\(\) - interval '([^']+)'/g,
      ),
    ).toBe(RETENTION.bookingClicks);
    // Cleared every hour once an hour old, in windows of ten minutes.
    expect(
      newest(
        /delete from public\.affiliate_click_rate_limits\s+where window_start < now\(\) - interval '([^']+)'/g,
      ),
    ).toBe("1 hour");
    expect(RETENTION.clickCode).toBe("3 hours");
    // A daily count starts again after 24 hours and is cleared at 25.
    expect(
      newest(
        /endpoint like '%-daily' and window_start < now\(\) - interval '([^']+)'/g,
      ),
    ).toBe("25 hours");
    expect(RETENTION.requestCode).toBe("2 days");
    const days = /const CONFIRM_DAYS = (\d+)/.exec(
      read("supabase/functions/newsletter-subscribe/index.ts"),
    )?.[1];
    expect(RETENTION.confirmationLink).toBe(`${days} days`);
  });

  it("is read past quotes and comments", () => {
    const sql = [
      "-- insert into public.audit_retention_policy values ('a', 'at', 1);",
      "/* insert into public.audit_retention_policy values ('a', 'at', 2); */",
      "insert into public.audit_retention_policy values -- was ('a', 'at', 3);",
      "  ('a', 'at', 40, 'its owner''s note; with -- and /* inside'),",
      "  ('b', 50, 'at', 'an older order');",
      "do $x$ begin perform 'insert; into'; end $x$;",
      "select 'insert into public.audit_retention_policy; (''a'', ''at'', 6)';",
    ].join("\n");
    expect(statements(sql)).toHaveLength(3);
    expect([...rulesIn([sql])]).toEqual([
      ["a", 40],
      ["b", 50],
    ]);
    // A later migration wins.
    const later =
      "insert into public.audit_retention_policy values ('a', 'at', 30);";
    expect(rulesIn([sql, later]).get("a")).toBe(30);
  });

  it("is typed on no legal page, only taken from RETENTION", () => {
    for (const page of LEGAL_PAGES)
      expect(words(read(page)), page).not.toMatch(
        /\b(?:after|for|within|up to|keep\w*) \d+ (?:hours|days|months|years)\b/i,
      );
  });
});

/** Law that is revoked or repealed, and a regulator whose office has ended. */
const GONE = new RegExp(
  [
    // Named only to say what took its place.
    "(?<!replaced the )Consumer Protection from Unfair Trading Regulations",
    "\\bCPRs\\b",
    "Data Protection Act 1998",
    "Disability Discrimination Act",
    // Abolished on 30 September 2026. The Information Commission replaced it.
    "(?<!formerly the )Information Commissioner's Office",
  ].join("|"),
  "i",
);

describe("the law the site names", () => {
  it("is in force", () => {
    const found = [
      ...files("src", /\.(?:tsx?|json|txt)$/),
      ...files("supabase/functions"),
    ].filter((file) => GONE.test(words(read(file))));
    expect(found).toEqual([]);
  });

  it("the guard sees the old words of each page", () => {
    for (const old of [
      "in full alignment with the <strong>\n Consumer Protection from Unfair Trading Regulations 2008 (CPRs)",
      "the Information\n          Commissioner's Office (ICO): www.ico.org.uk.",
      "the Information Commissioner&apos;s Office",
    ])
      expect(GONE.test(words(old)), old).toBe(true);
    expect(
      CONSENT_BY_USE.test(
        words(
          "By using the Website, you agree to the use of cookies as\n described",
        ),
      ),
    ).toBe(true);
    expect(
      CONSENT_BY_USE.test(
        "By using our service, you consent to our privacy policy and cookie usage",
      ),
    ).toBe(true);
    expect(
      notAllowed(
        "<strong>Google Analytics:</strong> Payment Processors, Live chat, Advertising networks, Social media integration",
      ),
    ).toHaveLength(5);
  });
});

describe("what the about page says of us and the market", () => {
  const about = words(read("src/pages/AboutUsPage.tsx"));
  it("types no count of providers and no market or NHS figure", () => {
    // The section that counted the providers we list went on 02/01/2027, on
    // the owner's instruction, with its launch date and funding claims.
    expect(about).not.toMatch(/providers\.length|building towards/);
    expect(about).not.toMatch(
      /\d[\d.,]* ?(?:million|billion|per cent|%)|\d+ weeks|\b(?:six|seven|eight|nine|ten|\d+) (?:trusted )?(?:UK )?provider/i,
    );
  });
});
