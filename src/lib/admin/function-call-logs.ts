/**
 * Which server functions keep a call log, for the hints beside the counts in
 * Crux Control. The browser cannot see the functions folder, so this list is
 * held to it by src/lib/ci/__tests__/function-call-logs.test.ts, which also
 * fails when a function is added that keeps no log.
 */
export const LOGGED_FUNCTIONS: readonly string[] = [
  "admin-recovery",
  "ai-human-context",
  "ai-test-mapper",
  "audit-biomarkers",
  "audit-provider-taxonomy",
  "blog-aggregate",
  "blood-test-analysis",
  "check-leaked-password-protection",
  "csp-report",
  "encrypt-sensitive-data",
  "encryption-status",
  "fhir-export",
  "gsc-resubmit-sitemap",
  "hidden-gap-detector",
  "indexnow-submit",
  "mfa-recovery",
  "mhc-edge-sync",
  "mhc-lml-scrape",
  "mhc-medichecks-sync",
  "mhc-page-scrape",
  "mhc-randox-scrape",
  "mhc-shopify-rich-sync",
  "mhc-shopify-sync",
  "newsletter-subscribe",
  "normalize-test-categories",
  "os-plugins",
  "partner-api-proxy",
  "price-alert-checker",
  "promote-provider-tests",
  "public-api",
  "randox-kit-images",
  "record-purge",
  "refresh-trustpilot-ratings",
  "resolve-section-mapping",
  "scrape-and-verify",
  "scrape-popular-tests",
  "scraper-health-check",
  "security-alert-notify",
  "security-scan-snapshot",
  "siem-export",
  "soc-action",
  "soc-cluster",
  "submit-complaint",
  "translate",
  "verify-admin-mfa",
  "verify-provider-images",
  "web-vitals-ingest",
];

/** The functions that keep none, by the reason. */
export const UNLOGGED_FUNCTIONS = {
  /** Answers 410 and does nothing. */
  retired: [
    "audit-scrape-completeness",
    "auth-throttle",
    "backfill-turnaround",
    "mcp-public",
    "medichecks-scraper",
    "popular-test-website-data",
    "provider-scraper",
    "quiz-recommendations",
    "refresh-live-comparison-panels",
    "refresh-randox-images",
    "scrape-medichecks",
    "send-test-notification",
    "sports-test-recommendations",
    "test-recommendations",
    "update-provider-tests",
  ],
  /** The old price functions, switched off by the LEGACY_SCRAPERS gate. */
  switchedOff: [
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
  ],
  /**
   * Asked every few minutes by an uptime service. Its 503 says that the health
   * check has stopped: a row for each poll, or an incident for each 503, would
   * add nothing.
   */
  outsideWatch: ["health-check-age"],
  /** Written by Lovable's plugin on each build, so a wrapper would be lost. */
  generated: ["mcp"],
} as const satisfies Record<string, readonly string[]>;

const unlogged = Object.values(UNLOGGED_FUNCTIONS).reduce(
  (sum, names) => sum + names.length,
  0,
);
export const FUNCTION_COUNT = LOGGED_FUNCTIONS.length + unlogged;

/** For a tile that counts calls or failures. */
export const CALL_LOG_HINT = `${LOGGED_FUNCTIONS.length} of ${FUNCTION_COUNT} functions keep a call log`;
/** The same under a set of tiles, with why the others keep none. */
export const CALL_LOG_NOTE = `${CALL_LOG_HINT}, and only their calls are counted here. ${UNLOGGED_FUNCTIONS.retired.length} of the others are retired and ${UNLOGGED_FUNCTIONS.switchedOff.length} are old price functions that are switched off. One only tells an outside uptime service that the health checks still run. The connection for AI assistants (mcp) keeps no log, so its failures do not show here.`;
