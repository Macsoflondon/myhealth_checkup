/**
 * Registry of provider blog sources (Deno copy for the blog-aggregate edge
 * function). Must stay identical to src/lib/blog/sources.ts — a vitest
 * (src/lib/blog/sources-parity.test.ts) fails if the two drift apart.
 *
 * Aggregator pattern only: we read public feeds/sitemaps and store the title,
 * the provider's own meta description, the hero image and a canonical link
 * back to the provider. No full-text article content is copied.
 */

export type BlogSourceType = "atom" | "rss" | "sitemap-og" | "edge-index";

export interface BlogSource {
  providerId: string;
  providerName: string;
  type: BlogSourceType;
  /** Feed URLs (atom/rss) or a sitemap URL (sitemap-og). */
  urls: string[];
  /** sitemap-og only: only sitemap entries containing this path count as articles. */
  pathFilter?: string;
  /** sitemap-og only: cap on how many article pages are fetched per run. */
  maxPages?: number;
  /**
   * atom/rss only: where the provider lists all its articles. A feed holds the
   * newest 30 at most, so an older article that is still live is not in it.
   */
  listing?: BlogListing;
}

/** The part of a site's sitemap that lists its articles. */
export interface BlogListing {
  /** The sitemap index. */
  sitemap: string;
  /** What the address path of each part that lists articles starts with. */
  part: string;
}

/** Every Shopify shop lists its articles in /sitemap_blogs_1.xml and on. */
const shopifyListing = (origin: string): BlogListing => ({
  sitemap: `${origin}/sitemap.xml`,
  part: "/sitemap_blogs_",
});

const MEDICHECKS_BLOG_HANDLES = [
  "autoimmune-disease",
  "biomarkers",
  "blood-testing",
  "fertility",
  "general-health",
  "hormone-health",
  "liver-health",
  "longevity",
  "male-hormone",
  "menopause",
  "mens-health",
  "mental-health",
  "news",
  "nutrition",
  "pcos",
  "sexual-health",
  "skin-health",
  "sports-performance",
  "testosterone",
  "thyroid",
  "vitamin-d",
  "weight-loss",
  "womens-health",
];

export const BLOG_SOURCES: BlogSource[] = [
  {
    providerId: "sports-blood-tests",
    providerName: "EDGE",
    type: "edge-index",
    urls: ["https://www.sportsbloodtests.co.uk/biomarkers/"],
    maxPages: 100,
  },
  {
    providerId: "medichecks",
    providerName: "Medichecks",
    type: "atom",
    urls: MEDICHECKS_BLOG_HANDLES.map(
      (handle) => `https://www.medichecks.com/blogs/${handle}.atom`,
    ),
    listing: shopifyListing("https://www.medichecks.com"),
  },
  {
    providerId: "goodbody-clinic",
    providerName: "Goodbody Clinic",
    type: "atom",
    urls: ["https://goodbodyclinic.com/blogs/goodbody-health-hub.atom"],
    listing: shopifyListing("https://goodbodyclinic.com"),
  },
  {
    providerId: "lola-health",
    providerName: "Lola Health",
    // Lola left Shopify on 07/12/2026 and publishes no feed any more.
    type: "sitemap-og",
    urls: ["https://lolahealth.com/sitemap.xml"],
    pathFilter: "/blogs/longevity/",
    maxPages: 30,
  },
  {
    providerId: "london-health-company",
    providerName: "London Health Company",
    type: "atom",
    // New articles go to the second blog since 21/12/2026. The first one's
    // feed is empty, and is kept in case articles return to it.
    urls: [
      "https://londonhealthcompany.co.uk/blogs/news.atom",
      "https://londonhealthcompany.co.uk/blogs/health-medical-information.atom",
    ],
    listing: shopifyListing("https://londonhealthcompany.co.uk"),
  },
  {
    providerId: "clinilabs",
    providerName: "Clinilabs",
    type: "atom",
    urls: ["https://www.clinilabs.co.uk/blogs/health-hub.atom"],
    listing: shopifyListing("https://www.clinilabs.co.uk"),
  },
  {
    providerId: "medical-diagnosis",
    providerName: "Medical Diagnosis",
    type: "rss",
    urls: ["https://www.medical-diagnosis.co.uk/feed"],
    // The plugin that writes its product-sitemap.xml lists its posts here.
    listing: {
      sitemap: "https://www.medical-diagnosis.co.uk/sitemap_index.xml",
      part: "/post-sitemap",
    },
  },
];

/**
 * Providers with no machine-readable blog source. Randox Health and London
 * Medical Laboratory render their listings client-side and publish neither a
 * feed nor article URLs in their sitemaps, so they are excluded rather than
 * surfaced as an empty filter.
 */
export const BLOG_SOURCES_UNAVAILABLE: {
  providerId: string;
  reason: string;
}[] = [
  {
    providerId: "randox",
    reason:
      "Blog index is client-rendered; no feed and no article URLs in sitemap",
  },
  {
    providerId: "london-medical-laboratory",
    reason: "No public blog index or sitemap",
  },
];

/** Keyword mapping onto the hub's existing category list. */
export const CATEGORY_RULES: { category: string; pattern: RegExp }[] = [
  {
    category: "Cancer Screening",
    pattern: /cancer|tumour|tumor|\bpsa\b|prostate|bowel cancer|melanoma/i,
  },
  { category: "Thyroid", pattern: /thyroid|\btsh\b|hypothyroid|hyperthyroid/i },
  {
    category: "Hormones",
    pattern:
      /hormone|testosterone|oestrogen|estrogen|menopause|pcos|fertility|cortisol|libido/i,
  },
  {
    category: "Heart Health",
    pattern:
      /heart|cardiac|cardiovascular|cholesterol|blood pressure|lipid|triglyceride/i,
  },
  {
    category: "Diabetes",
    pattern: /diabet|hba1c|insulin|blood sugar|glucose/i,
  },
  {
    category: "Gut Health",
    pattern: /\bgut\b|liver|digest|microbiome|coeliac|\bibs\b|stomach/i,
  },
  {
    category: "Vitamins",
    pattern: /vitamin|iron|ferritin|folate|b12|magnesium|zinc|deficien/i,
  },
  {
    category: "Mental Health",
    pattern: /mental health|stress|anxiety|depress|sleep|burnout|mood/i,
  },
];

export function categoriseArticle(text: string): string {
  for (const rule of CATEGORY_RULES) {
    if (rule.pattern.test(text)) return rule.category;
  }
  return "Wellness";
}
