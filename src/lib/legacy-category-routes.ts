/**
 * Old /category/:slug addresses and the page each one moved to. The routes
 * answer these with a server-side 301, so crawlers following old links
 * reach the page instead of an empty shell that redirected in the browser.
 */
const LEGACY_CATEGORY_ROUTES = new Map<string, string>(
  Object.entries({
    "mens-health": "/tests/mens-health",
    "womens-health": "/tests/womens-health",
    heart: "/tests/heart",
    "heart-health": "/tests/heart",
    diabetes: "/tests/diabetes",
    vitamins: "/tests/vitamins",
    "vitamins-minerals": "/tests/vitamins",
    gut: "/tests/gut",
    "gut-health": "/tests/gut",
    cancer: "/tests/cancer",
    "cancer-screening": "/tests/cancer",
    thyroid: "/tests/thyroid",
    hormones: "/tests/hormones",
    wellness: "/wellness",
    "sports-performance": "/sports-performance",
    fertility: "/fertility-tests",
    "at-home": "/at-home-tests",
    popular: "/popular-tests",
    "general-health": "/test/general-health",
    "male-hormones": "/test/male-hormones",
    "female-hormones": "/test/female-hormones",
    "vitamin-d": "/guides/vitamin-d-test",
    "iron-profile": "/test/iron-profile",
    "lipid-profile": "/test/lipid-profile",
    "well-woman": "/test/well-woman",
  }),
);

/** The page an old category slug moved to, or null for a slug that never existed. */
export const legacyCategoryTarget = (slug: string): string | null =>
  LEGACY_CATEGORY_ROUTES.get(slug.toLowerCase()) ?? null;
