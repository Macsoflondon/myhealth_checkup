/**
 * The site's sitemap: which addresses it lists and how it is written.
 *
 * src/routes/sitemap[.]xml.ts serves it from the live catalogue. The checks in
 * scripts/ build the same list through scripts/generate-sitemap.ts. Imports are
 * relative so that both can load this file.
 *
 * Only pages a search engine may index belong here.
 */
import { biomarkerGuides } from "../../data/biomarkerGuides";
import { goalPages } from "../../data/goalPages";
import { symptomPages } from "../../data/symptomPages";

export const SITE_ORIGIN = "https://myhealthcheckup.co.uk";

/**
 * Pages that are never listed. public/robots.txt closes the same paths, and
 * src/lib/seo/sitemap.test.ts holds the two lists and the routes together.
 */
export const PRIVATE_PREFIXES: readonly string[] = [
  "/admin",
  "/api",
  "/auth",
  "/reset-password",
  "/dashboard",
  "/health-dashboard",
  "/portal",
  "/notification-history",
  "/feedback",
  "/control",
  "/.lovable",
];

export interface SitemapEntry {
  path: string;
  lastmod?: string;
  changefreq?:
    "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: string;
}

/** A listed test, as unified_provider_tests names it. */
export interface SitemapTest {
  id: string | null;
  provider_id: string | null;
  /** An add-on's page asks not to be indexed, so it is not listed. */
  is_addon?: boolean | null;
}

/** What a read of the listed tests must ask for. */
export const SITEMAP_TEST_COLUMNS = "id,provider_id,is_addon";

const listedPages: SitemapEntry[] = [
  {
    path: "/blog/testosterone-levels-by-age",
    lastmod: "2027-01-01",
    changefreq: "monthly",
    priority: "0.8",
  },
  {
    path: "/blog/private-blood-test-cost-guide",
    lastmod: "2026-07-19",
    changefreq: "monthly",
    priority: "0.8",
  },
  {
    path: "/blog/ferritin-vs-iron-comparison-guide",
    lastmod: "2026-07-19",
    changefreq: "monthly",
    priority: "0.8",
  },
  {
    path: "/",
    lastmod: "2026-04-09",
    changefreq: "weekly",
    priority: "1.0",
  },
  {
    path: "/compare",
    lastmod: "2026-04-09",
    changefreq: "weekly",
    priority: "0.9",
  },
  {
    path: "/test-categories",
    lastmod: "2026-04-09",
    changefreq: "weekly",
    priority: "0.9",
  },
  {
    path: "/how-it-works",
    lastmod: "2026-03-15",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/about",
    lastmod: "2026-03-15",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/compare/symptoms",
    lastmod: "2026-04-09",
    changefreq: "weekly",
    priority: "0.8",
  },
  {
    path: "/compare/goals",
    lastmod: "2026-04-09",
    changefreq: "weekly",
    priority: "0.8",
  },
  {
    path: "/tests/hormones",
    lastmod: "2026-04-09",
    changefreq: "weekly",
    priority: "0.8",
  },
  {
    path: "/tests/thyroid",
    lastmod: "2026-04-09",
    changefreq: "weekly",
    priority: "0.8",
  },
  {
    path: "/tests/vitamins",
    lastmod: "2026-04-09",
    changefreq: "weekly",
    priority: "0.8",
  },
  {
    path: "/tests/diabetes",
    lastmod: "2026-04-09",
    changefreq: "weekly",
    priority: "0.8",
  },
  {
    path: "/tests/heart",
    lastmod: "2026-04-09",
    changefreq: "weekly",
    priority: "0.8",
  },
  {
    path: "/tests/cancer",
    lastmod: "2026-04-09",
    changefreq: "weekly",
    priority: "0.8",
  },

  {
    path: "/tests/blood-tests",
    lastmod: "2026-12-23",
    changefreq: "daily",
    priority: "0.9",
  },
  {
    path: "/tests/general-health",
    lastmod: "2026-04-09",
    changefreq: "weekly",
    priority: "0.8",
  },
  {
    path: "/tests/mens-health",
    lastmod: "2026-04-09",
    changefreq: "weekly",
    priority: "0.8",
  },
  {
    path: "/tests/womens-health",
    lastmod: "2026-04-09",
    changefreq: "weekly",
    priority: "0.8",
  },
  {
    path: "/tests/gut",
    lastmod: "2026-04-09",
    changefreq: "weekly",
    priority: "0.8",
  },

  {
    path: "/compare/goals/longevity",
    lastmod: "2026-04-09",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/compare/goals/performance",
    lastmod: "2026-04-09",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/compare/goals/weight-loss",
    lastmod: "2026-04-09",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/compare/goals/preventative-health",
    lastmod: "2026-04-09",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/compare/symptoms/fatigue",
    lastmod: "2026-04-09",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/compare/symptoms/low-mood",
    lastmod: "2026-04-09",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/compare/symptoms/hair-loss",
    lastmod: "2026-04-09",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/compare/symptoms/weight-gain",
    lastmod: "2026-04-09",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/compare/symptoms/low-libido",
    lastmod: "2026-04-09",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/fertility-tests",
    lastmod: "2026-04-09",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/sports-performance",
    lastmod: "2026-04-09",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/wellness",
    lastmod: "2026-04-09",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/popular-tests",
    lastmod: "2026-04-09",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/at-home-tests",
    lastmod: "2026-04-09",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/test/general-health",
    lastmod: "2026-04-09",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/test/male-hormones",
    lastmod: "2026-04-09",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/test/iron-profile",
    lastmod: "2026-04-09",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/test/lipid-profile",
    lastmod: "2026-04-09",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/test/well-woman",
    lastmod: "2026-04-09",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/test/female-hormones",
    lastmod: "2026-04-09",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/trusted-providers",
    lastmod: "2026-04-09",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/providers/compare",
    lastmod: "2026-04-09",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/faqs",
    lastmod: "2026-03-15",
    changefreq: "monthly",
    priority: "0.5",
  },
  {
    path: "/blog",
    lastmod: "2026-04-09",
    changefreq: "weekly",
    priority: "0.6",
  },
  {
    path: "/contact",
    lastmod: "2026-03-15",
    changefreq: "monthly",
    priority: "0.5",
  },
  {
    path: "/partners",
    lastmod: "2026-03-15",
    changefreq: "monthly",
    priority: "0.5",
  },
  {
    path: "/privacy-policy",
    lastmod: "2026-02-01",
    changefreq: "yearly",
    priority: "0.3",
  },
  {
    path: "/terms",
    lastmod: "2026-02-01",
    changefreq: "yearly",
    priority: "0.3",
  },
  {
    path: "/cookies",
    lastmod: "2026-02-01",
    changefreq: "yearly",
    priority: "0.3",
  },
  {
    path: "/accessibility",
    lastmod: "2026-02-01",
    changefreq: "yearly",
    priority: "0.3",
  },
  {
    path: "/how-we-rank",
    lastmod: "2026-03-15",
    changefreq: "monthly",
    priority: "0.5",
  },
  {
    path: "/sitemap",
    lastmod: "2026-04-09",
    changefreq: "monthly",
    priority: "0.3",
  },
  {
    path: "/legal",
    lastmod: "2026-05-28",
    changefreq: "yearly",
    priority: "0.3",
  },
  {
    path: "/modern-slavery",
    lastmod: "2026-05-28",
    changefreq: "yearly",
    priority: "0.3",
  },
  {
    path: "/affiliate-disclosure",
    lastmod: "2026-05-28",
    changefreq: "yearly",
    priority: "0.3",
  },
  {
    path: "/fair-trading",
    lastmod: "2026-05-28",
    changefreq: "yearly",
    priority: "0.3",
  },
  {
    path: "/review-scores-policy",
    lastmod: "2027-01-02",
    changefreq: "yearly",
    priority: "0.3",
  },
  {
    path: "/complaints",
    lastmod: "2026-05-28",
    changefreq: "yearly",
    priority: "0.3",
  },
  {
    path: "/about/medical-review",
    lastmod: "2026-05-28",
    changefreq: "monthly",
    priority: "0.5",
  },
  {
    path: "/find-test",
    lastmod: "2026-05-28",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/biomarker-database",
    lastmod: "2026-04-20",
    changefreq: "weekly",
    priority: "0.8",
  },
  {
    path: "/cancer-screening-compare",
    lastmod: "2026-04-20",
    changefreq: "weekly",
    priority: "0.8",
  },
  {
    path: "/cancer-biomarkers-reference",
    lastmod: "2026-04-20",
    changefreq: "weekly",
    priority: "0.7",
  },
  {
    path: "/conditions",
    lastmod: "2026-04-20",
    changefreq: "monthly",
    priority: "0.6",
  },
  {
    path: "/medichecks/mens-health",
    lastmod: "2026-04-20",
    changefreq: "monthly",
    priority: "0.6",
  },
  {
    path: "/guides",
    lastmod: "2026-05-31",
    changefreq: "weekly",
    priority: "0.8",
  },
  {
    path: "/guides/testosterone-test",
    lastmod: "2026-05-31",
    changefreq: "monthly",
    priority: "0.8",
  },
  {
    path: "/guides/low-testosterone-symptoms",
    lastmod: "2026-05-31",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/guides/cortisol-test",
    lastmod: "2026-05-31",
    changefreq: "monthly",
    priority: "0.8",
  },
  {
    path: "/guides/ferritin-test",
    lastmod: "2026-05-31",
    changefreq: "monthly",
    priority: "0.8",
  },
  {
    path: "/guides/vitamin-d-test",
    lastmod: "2026-05-31",
    changefreq: "monthly",
    priority: "0.8",
  },
  {
    path: "/guides/thyroid-test",
    lastmod: "2026-05-31",
    changefreq: "monthly",
    priority: "0.8",
  },
  {
    path: "/guides/liver-function-test",
    lastmod: "2026-05-31",
    changefreq: "monthly",
    priority: "0.8",
  },
  {
    path: "/guides/kidney-function-test",
    lastmod: "2026-05-31",
    changefreq: "monthly",
    priority: "0.8",
  },
  {
    path: "/guides/crp-test",
    lastmod: "2026-05-31",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/guides/autoimmune-blood-test",
    lastmod: "2026-05-31",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/guides/finger-prick-blood-test",
    lastmod: "2026-05-31",
    changefreq: "monthly",
    priority: "0.7",
  },
  {
    path: "/guides/female-hormone-test",
    lastmod: "2026-05-31",
    changefreq: "monthly",
    priority: "0.8",
  },
  { path: "/trust", changefreq: "monthly", priority: "0.6" },
  { path: "/hidden-gap-detector", changefreq: "monthly", priority: "0.6" },
];

/**
 * Symptom, goal and guide pages come from the data files that make the
 * pages, so a page added there is in the sitemap without a second edit. The
 * hand list above went on naming 5 of 15 symptom pages and 12 of 13 guides
 * (found 30/12/2026). An entry already listed above keeps its own dates.
 */
const dataPages: SitemapEntry[] = [
  ...symptomPages.map((page) => `/compare/symptoms/${page.slug}`),
  ...goalPages.map((page) => `/compare/goals/${page.slug}`),
  ...biomarkerGuides.map((guide) => `/guides/${guide.slug}`),
].map((path) => ({ path, changefreq: "monthly", priority: "0.7" }));

/** The API answers with at most this many rows, whatever limit is asked for. */
export const PAGE_SIZE = 1000;

/** Reads every listed test, a page at a time. Throws when any page fails. */
export async function readAllTests(
  readPage: (from: number, to: number) => Promise<SitemapTest[]>,
): Promise<SitemapTest[]> {
  const tests: SitemapTest[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const page = await readPage(from, from + PAGE_SIZE - 1);
    tests.push(...page);
    if (page.length < PAGE_SIZE) return tests;
  }
}

/**
 * Test pages carry no date. The only dates the catalogue holds move on every
 * price sync, six hours apart, whether or not the page changed, and a search
 * engine that sees "changed today" on every page every day ignores the field.
 */
function cataloguePages(tests: readonly SitemapTest[]): SitemapEntry[] {
  const listed = tests.filter(
    (test): test is SitemapTest & { id: string; provider_id: string } =>
      Boolean(test.id && test.provider_id),
  );
  const providers = new Set(listed.map((test) => test.provider_id));
  return [
    ...listed
      .filter((test) => !test.is_addon)
      .map((test) => ({
        path: `/provider/${encodeURIComponent(test.provider_id)}/tests/${encodeURIComponent(test.id)}`,
        changefreq: "weekly" as const,
        priority: "0.6",
      })),
    ...[...providers].map((id) => ({
      path: `/provider/${encodeURIComponent(id)}`,
      changefreq: "weekly" as const,
      priority: "0.8",
    })),
  ];
}

export const isPrivatePath = (path: string): boolean =>
  PRIVATE_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));

/** Every address, each once. */
export function sitemapEntries(tests: readonly SitemapTest[]): SitemapEntry[] {
  const seen = new Set<string>();
  return [...listedPages, ...dataPages, ...cataloguePages(tests)].filter(
    ({ path }) => {
      if (isPrivatePath(path) || seen.has(path)) return false;
      seen.add(path);
      return true;
    },
  );
}

export function renderSitemap(entries: readonly SitemapEntry[]): string {
  const urls = entries.map((entry) =>
    [
      "  <url>",
      `    <loc>${SITE_ORIGIN}${entry.path}</loc>`,
      entry.lastmod && `    <lastmod>${entry.lastmod}</lastmod>`,
      entry.changefreq && `    <changefreq>${entry.changefreq}</changefreq>`,
      entry.priority && `    <priority>${entry.priority}</priority>`,
      "  </url>",
    ]
      .filter(Boolean)
      .join("\n"),
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    "</urlset>",
  ].join("\n");
}
