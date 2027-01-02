/**
 * Which edge functions a page on another site may read. An admin function
 * answers through withAdminCors (the site and this project's previews only),
 * and one that only servers call sends no CORS header, so a token taken by a
 * script elsewhere cannot be used from there.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = "supabase/functions";

/** Open to any origin on purpose: visitors, browsers and AI agents call them. */
const PUBLIC = [
  "ai-human-context",
  "blood-test-analysis",
  "csp-report",
  "fhir-export", // a recipient opens a shared record with a link, no account
  "hidden-gap-detector",
  "newsletter-subscribe",
  "public-api",
  "submit-complaint",
  "translate",
  "web-vitals-ingest",
];
/** Switched off by legacyGate, and changed only by the package that owns them. */
const KEPT_OLD = [
  "apify-ingest",
  "apify-scrape-provider",
  "clinilabs-scraper",
  "goodbody-scraper",
  "lola-health-scraper",
  "london-health-scraper",
  "medical-diagnosis-scraper",
  "medichecks-firecrawl",
  "purge-and-rescrape",
  "randox-scraper",
  "run-all-scrapers",
  "scrape-london-lab",
  "sync-apify-data",
  "trigger-all-scrapers",
];
/** Not in Crux Control: a partner's own page may read it. */
const OTHER = ["partner-api-proxy"];

const code = (name: string): string =>
  readdirSync(join(ROOT, name), { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".ts") && !/[._]test\.ts$/.test(file))
    .map((file) => readFileSync(join(ROOT, name, file), "utf8"))
    .join("\n");
const functions = readdirSync(ROOT).filter(
  (name) => !name.startsWith("_") && existsSync(join(ROOT, name, "index.ts")),
);
const anyOrigin = (source: string): boolean =>
  // Written any way: "*", the caller's own origin, or headers.set(). Taking
  // the header away is not giving it.
  /(?<!delete\(\s*)["'`]Access-Control-Allow-Origin["'`]/i.test(source) ||
  /\bcorsHeaders\b/.test(source);
/** Retired: it answers 410 and holds nothing to read. */
const retired = (source: string): boolean =>
  /status: 410/.test(source) && !/createClient/.test(source);

describe("who may read an edge function's answer", () => {
  it("only public functions answer any origin", () => {
    const open = functions.filter((name) => {
      const source = code(name);
      return anyOrigin(source) && !retired(source);
    });
    const allowed = [...PUBLIC, ...KEPT_OLD, ...OTHER];
    expect(open.filter((name) => !allowed.includes(name))).toEqual([]);
    // A function that stopped leaves the list.
    expect(allowed.filter((name) => !open.includes(name))).toEqual([]);
  });

  it("every function Crux Control calls names the site's origin", () => {
    for (const name of [
      "admin-recovery",
      "ai-test-mapper",
      "check-leaked-password-protection",
      "encrypt-sensitive-data",
      "encryption-status",
      "gsc-resubmit-sitemap",
      "indexnow-submit",
      "mfa-recovery",
      "normalize-test-categories",
      "os-plugins",
      "resolve-section-mapping",
      "security-scan-snapshot",
      "soc-action",
      "soc-cluster",
      "verify-admin-mfa",
      "verify-provider-images",
    ])
      expect(code(name), name).toMatch(/\bwithAdminCors\(/);
  });

  it("a function no browser calls sends no CORS header", () => {
    for (const name of ["security-alert-notify", "siem-export"])
      expect(code(name), name).not.toMatch(/Access-Control|[cC]ors/);
  });
});
