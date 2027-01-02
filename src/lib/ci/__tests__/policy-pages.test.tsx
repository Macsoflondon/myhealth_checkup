// What the policy pages say must match the site. The owner's regulatory review
// of 02/01/2027 found consent implied by use, compliance claims, bookings and
// payments the site does not take, cookies it does not set and a cut-down
// registered office.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { COMPANY } from "../../../../supabase/functions/_shared/company";
import {
  DATA_COMPLAINT_LIMIT,
  REPLY_TIME,
} from "../../../../supabase/functions/_shared/reply-time";
import AffiliateDisclosure from "@/components/compliance/AffiliateDisclosure";
import FairTradingPolicy from "@/components/compliance/FairTradingPolicy";
import PrivacyPolicy from "@/components/compliance/PrivacyPolicy";
import { ReviewScoresPolicy } from "@/components/compliance/ReviewScoresPolicy";
import { STORED_ITEMS, UNREACHABLE_KEYS } from "@/lib/legal/browser-storage";
import { RETENTION } from "@/lib/legal/data-retention";
import {
  nextReviewDue,
  POLICY_DATES,
  ukDate,
  type PolicyId,
} from "@/lib/legal/policy-dates";
import AccessibilityPage from "@/pages/AccessibilityPage";
import ComplaintsPage from "@/pages/ComplaintsPage";
import CookiePolicyPage from "@/pages/CookiePolicyPage";
import MedicalReviewPage from "@/pages/MedicalReviewPage";
import TermsConditionsPage from "@/pages/TermsConditionsPage";

const nothing = vi.hoisted(() => () => null);
vi.mock("@/lib/router-compat", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));
vi.mock("react-helmet-async", () => ({ Helmet: nothing }));
vi.mock("@/components/layout/Header", () => ({ default: nothing }));
vi.mock("@/components/layout/Footer", () => ({ default: nothing }));

const textOf = (Page: ComponentType): string => {
  const { container, unmount } = render(<Page />);
  const text = (container.textContent ?? "").replace(/\s+/g, " ");
  unmount();
  return text;
};

/** What a file says, without comments, tags or line breaks. */
const words = (text: string): string =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/^\s*(?:\/\/|#).*$/gm, " ")
    .replace(/<\/?[a-z][^<>]*>/gi, " ")
    .replace(/\{" "\}/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

const files = execFileSync(
  "git",
  [
    "ls-files",
    "-co",
    "--exclude-standard",
    "src",
    "plugins",
    "supabase/functions",
    "public/llms.txt",
    "public/.well-known",
  ],
  { encoding: "utf8" },
)
  .split("\n")
  .filter(
    (file) =>
      /\.(tsx?|json|txt)$/.test(file) &&
      !/[._]test\.|\.gen\.|_vendor|\/fixtures\/|integrations\/supabase\/types/.test(
        file,
      ),
  );
const sources = files.map((file) => ({
  file,
  text: readFileSync(file, "utf8"),
}));
const migrations = readdirSync("supabase/migrations")
  .filter((file) => file.endsWith(".sql"))
  .sort()
  .map((file) =>
    readFileSync(`supabase/migrations/${file}`, "utf8").replace(/--.*$/gm, ""),
  )
  .join("\n");

/** Each fault the review found, with the sentence that held it. */
const FAULTS: readonly { rule: RegExp; removed: readonly string[] }[] = [
  {
    // Consent or agreement taken from using the site.
    rule: /\bby (?:using|accessing|continuing|visiting|browsing)\b[^.]{0,80}\b(?:you (?:\w+ ){0,2}(?:agree|consent|accept)|(?:is|means|constitutes) (?:consent|acceptance))|continued use\b[^.]{0,80}\b(?:constitutes|means|is) (?:your )?(?:acceptance|agreement|consent)/i,
    removed: [
      "By using our website, you agree to this privacy policy.",
      "By using the Website, you agree to the use of cookies as described",
      "By using our service, you consent to our privacy policy and cookie usage",
      "Continued use of our services after changes constitutes acceptance of the modified terms.",
    ],
  },
  {
    // Compliance with data protection law that nobody certified.
    rule: /\b(?:GDPR|PECR|Data Protection Act(?: 2018)?)[- ]compliant\b|\b(?:we |policy, which )(?:\w+ )?compl(?:y|ies) (?:\w+ )?with\b[^.]{0,40}\b(?:GDPR|Data Protection)|personal data in compliance with/i,
    removed: [
      "We comply fully with the UK General Data Protection Regulation (UK GDPR)",
      "UK GDPR compliant. We collect only what we need.",
      '{ label: "GDPR compliant" }',
      "GDPR-compliant privacy practices explained clearly.",
      "is governed by our Privacy policy, which complies with UK GDPR requirements.",
      "protect your personal data in compliance with UK GDPR.",
    ],
  },
  {
    // Bookings, payments and support the site does not offer.
    rule: /booking facilitation|facilitate the booking|book(?:ing)? a test through our|payment processors:|live chat and help desk|secure booking (?:with|platform|system)/i,
    removed: [
      "Booking facilitation with accredited providers",
      "When you book a test through our platform, you enter into a direct contract",
      "We act as an intermediary to facilitate the booking process.",
      "Payment Processors: Secure payment processing",
      "Live chat and help desk functionality",
      "Secure booking with instant confirmation",
    ],
  },
  {
    // A short address in place of the registered office.
    rule: /Clapham,? (?:SW )?London|(?:Flat )?2\/369 Clapham/i,
    removed: [
      "Clapham, SW London, United Kingdom",
      "Clapham, London, United Kingdom",
      "Flat 2/369 Clapham Road, London",
    ],
  },
  {
    // The regulations the 2024 Act replaced, cited as if they applied.
    rule: /(?:under|with|by) the Consumer Protection from Unfair Trading Regulations|\bCPRs\b/i,
    removed: [
      "in line with the Consumer Protection from Unfair Trading Regulations 2008",
    ],
  },
  {
    // The CMA takes no individual complaints; no record names an adviser.
    rule: /(?:refer|escalate|complain|take)\b[^.]{0,60}\bto the (?:Competition and Markets Authority|CMA)|legal and regulatory advis|prohibit parity/i,
    removed: [
      "consumers may refer the matter to the Competition and Markets Authority (CMA) or Trading Standards.",
      "We work with legal and regulatory advisers to help us follow UK consumer protection",
      "we prohibit parity clauses or MFN terms",
    ],
  },
];

describe("faults the regulatory review removed", () => {
  it("are recognised", () => {
    for (const { rule, removed } of FAULTS)
      for (const sentence of removed) expect(sentence).toMatch(rule);
  });

  it("are in no page, email, prompt or public file", () => {
    expect(sources.length).toBeGreaterThan(500);
    const found = sources.flatMap(({ file, text }) =>
      FAULTS.flatMap(({ rule }) => {
        const match = words(text).match(rule);
        return match ? [`${file}: ${match[0]}`] : [];
      }),
    );
    expect(found).toEqual([]);
  });
});

describe("policy dates", () => {
  const ids = Object.keys(POLICY_DATES) as PolicyId[];

  it("have a next review that is not overdue", () => {
    const today = new Date().toISOString().slice(0, 10);
    const overdue = ids.filter((id) => nextReviewDue(id) < today);
    expect(
      overdue,
      "Ask the owner to review these pages, then update policy-dates.ts",
    ).toEqual([]);
  });

  it("put the next review one year after the last", () => {
    for (const id of ids)
      expect(nextReviewDue(id)).toBe(
        POLICY_DATES[id].reviewed.replace(/^\d{4}/, (year) =>
          String(Number(year) + 1),
        ),
      );
  });

  it("are what each page shows", () => {
    const pages: Record<PolicyId, ComponentType> = {
      privacy: PrivacyPolicy,
      cookies: CookiePolicyPage,
      terms: TermsConditionsPage,
      fairTrading: FairTradingPolicy,
      affiliateDisclosure: AffiliateDisclosure,
      reviewScores: ReviewScoresPolicy,
    };
    for (const id of ids) {
      const text = textOf(pages[id]);
      expect(text).toContain(
        `Last reviewed:${ukDate(POLICY_DATES[id].reviewed)}`,
      );
      expect(text).toContain(`Next review due:${ukDate(nextReviewDue(id))}`);
    }
  });
});

describe("the cookie policy", () => {
  const listed = new Set(STORED_ITEMS.map(({ name }) => name));
  const code = sources.filter(
    ({ file }) =>
      /^src\//.test(file) && file !== "src/lib/legal/browser-storage.ts",
  );

  it("lists every key the code stores", () => {
    const stored = code.flatMap(({ file, text }) => {
      if (!/(?:local|session)Storage\b[^;]{0,40}\.?setItem\(/.test(text))
        return [];
      const names = new Map(
        [...text.matchAll(/const (\w+)\s*=\s*\n?\s*"([^"]+)"/g)].map(
          ([, name, value]) => [name, value] as const,
        ),
      );
      return [...text.matchAll(/Storage\.setItem\(\s*("[^"]+"|\w+)/g)].map(
        ([, key = ""]) => ({
          file,
          key: key.startsWith('"') ? key.slice(1, -1) : names.get(key),
        }),
      );
    });
    expect(stored.length).toBeGreaterThan(8);
    const missing = stored.filter(
      ({ file, key }) =>
        // Its keys are made per account: "myhealthcheckup-…".
        file !== "src/services/UserPreferencesService.ts" &&
        !(key && (listed.has(key) || UNREACHABLE_KEYS.includes(key))),
    );
    expect(missing).toEqual([]);
  });

  it("lists nothing that the code no longer stores", () => {
    const gone = STORED_ITEMS.filter(
      ({ name, external }) =>
        !external &&
        !code.some(({ text }) => text.includes(name.replace("-…", ""))),
    );
    expect(gone).toEqual([]);
  });

  it("leaves out only keys behind a page with no route", () => {
    const routes = sources.filter(({ file }) => /^src\/routes\//.test(file));
    expect(routes.some(({ text }) => /pages\/Auth"/.test(text))).toBe(false);
  });

  it("shows each item with how long it lasts", () => {
    const text = textOf(CookiePolicyPage);
    for (const { name, lasts } of STORED_ITEMS) {
      expect(text).toContain(name);
      expect(text).toContain(lasts);
    }
    expect(text).not.toMatch(/retargeting|typically 1.24 months/i);
  });
});

describe("the privacy policy", () => {
  const text = textOf(PrivacyPolicy);

  it("gives the periods the clean-up jobs apply", () => {
    const interval =
      /affiliate_clicks where clicked_at < now\(\) - interval '24 months'/;
    expect(migrations).toMatch(interval);
    expect(migrations).toMatch(
      /csp_reports\s+WHERE received_at < now\(\) - interval '+30 days/i,
    );
    expect(migrations).toMatch(
      /edge_function_logs\s+WHERE created_at < now\(\) - interval '+30 days/i,
    );
    expect(migrations).toMatch(
      /protected_call_log\s+WHERE created_at < now\(\) - INTERVAL '90 days'/i,
    );
    expect(migrations).toMatch(
      /role_audit_log\s+WHERE created_at < now\(\) - INTERVAL '365 days'/i,
    );
    expect(migrations).toMatch(/'web_vitals'[^)]*\b90\b/);
    expect(migrations).toMatch(/'audit_logs'[^)]*\b400\b/);
    expect(RETENTION).toMatchObject({
      bookingClicks: { months: 24 },
      blockedScripts: { days: 30 },
      functionCalls: { days: 30 },
      protectedCalls: { days: 90 },
      roleChanges: { days: 365 },
      pageSpeed: { days: 90 },
      auditRecords: { days: 400 },
    });
    expect(text).toContain("24 months.");
  });

  it("gives one basis for each use, and every right the law adds", () => {
    expect(text).toContain("You can object to direct marketing at any time.");
    expect(text).toContain("reply to any of them");
    expect(text).toContain(
      `acknowledge your complaint ${DATA_COMPLAINT_LIMIT}`,
    );
    expect(text).toContain("Explicit consent, which you give with the box");
    for (const name of [
      "Lovable",
      "Supabase",
      "Resend",
      "Cookiebot",
      "Anthropic",
      "Google",
    ])
      expect(text).toContain(name);
  });
});

describe("the other pages", () => {
  it("give the full registered office", () => {
    for (const Page of [
      PrivacyPolicy,
      CookiePolicyPage,
      TermsConditionsPage,
      FairTradingPolicy,
      ComplaintsPage,
    ])
      expect(textOf(Page)).toContain(COMPANY.registeredOffice);
  });

  it("keep the liability and rights the law protects in the terms", () => {
    const terms = textOf(TermsConditionsPage);
    expect(terms).toMatch(/death or personal injury caused by our negligence/);
    expect(terms).toMatch(/and for fraud/);
    expect(terms).toMatch(/your rights as a consumer/);
    expect(terms).toMatch(/law of England and Wales/);
    expect(terms).toMatch(/Scottish courts/);
    expect(terms).toMatch(/courts of Northern Ireland/);
    expect(terms).toContain("we take no bookings or payments");
    expect(terms).not.toMatch(/amount paid by you/);
  });

  it("send an unsettled complaint to Citizens Advice", () => {
    for (const Page of [FairTradingPolicy, ComplaintsPage])
      expect(textOf(Page)).toContain("Citizens Advice consumer service");
    expect(textOf(FairTradingPolicy)).toContain(REPLY_TIME);
  });

  it("do not say that every page had a clinical review", () => {
    const review = textOf(MedicalReviewPage);
    expect(review).toContain(
      "An entry that has not been reviewed yet says so.",
    );
    expect(review).not.toMatch(/at least every 12 months/);
    // The reviewer alone may change what records his own work.
    expect(review).toContain("Reviewing since 2025-04");
  });

  it("do not claim that the site meets WCAG in full", () => {
    const text = textOf(AccessibilityPage);
    expect(text).toContain("does not fully meet WCAG 2.2 AA");
    expect(text).not.toMatch(
      /NVDA|user testing with|fully (?:conforms|accessible)|full keyboard navigation/i,
    );
  });
});
