import { ownEntry } from "@/lib/own-entry";
import { serializeJsonLd } from "@/lib/seo/json-ld";
import { useLocation, useSearchParams } from "@/lib/router-compat";
import { Helmet } from "react-helmet-async";
import { findSubcategoryBySlug } from "@/config/subcategoryMap";

/**
 * Route-driven breadcrumb. Skips on the homepage and noisy admin/auth/dashboard
 * routes. Emits BreadcrumbList JSON-LD for SEO (audit item 2.7 / 3.3).
 */

const HIDDEN_PREFIXES = [
  "/admin",
  "/auth",
  "/reset-password",
  "/dashboard",
  "/provider",
  "/providers",
];

/**
 * Steps with no page of their own. The crumb leads to the page that does the
 * job, as the category landing pages' own trail has it: until 01/01/2027 the
 * blood tests hub gave search engines /tests, which answers 404.
 */
const STEP_PAGES: Record<string, string> = {
  "/tests": "/test-categories",
  "/test": "/test-categories",
};

const SLUG_LABELS: Record<string, string> = {
  compare: "Compare tests",
  "compare-by-symptom": "By symptom",
  "compare-by-goal": "By goal",
  symptoms: "Symptoms",
  goals: "Goals",
  tests: "Tests",
  category: "Categories",
  categories: "Categories",
  providers: "Providers",
  provider: "Provider",
  "health-resource-hub": "Health Resource Hub",
  blog: "Health Resource Hub",
  "biomarker-database": "Complete biomarker reference library",
  "cancer-screening": "Cancer screening",
  "cancer-screening-compare": "Cancer screening compare",
  "cancer-biomarkers-reference": "Cancer biomarkers",
  "blood-test-analysis": "Blood test analysis",
  "intelligent-search": "Search",
  "assisted-test-finder": "Test finder",
  "find-test": "Test finder",
  "how-it-works": "How it works",
  "how-we-rank": "How we rank",
  "about-us": "About us",
  contact: "Contact",
  faqs: "FAQs",
  "privacy-policy": "Privacy policy",
  "terms-conditions": "Terms and conditions",
  "cookie-policy": "Cookie policy",
  "affiliate-disclosure": "Affiliate disclosure",
  "modern-slavery": "Modern slavery statement",
  "fair-trading-policy": "Fair trading policy",
  "review-scores-policy": "Review scores policy",
  accessibility: "Accessibility",
  legal: "Legal",
  partners: "Partners",
  "trusted-providers": "Providers we compare",
  recommendations: "Recommendations",
  notifications: "Notifications",
  sitemap: "Sitemap",
  locations: "Locations",
};

/** The words of an address as typed: one with a broken escape stays as it is. */
const decoded = (slug: string): string => {
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
};

const humanise = (slug: string) =>
  ownEntry(SLUG_LABELS, slug) ??
  decoded(slug)
    .replace(/-/g, " ")
    .replace(/^\w/, (c) => c.toUpperCase());

const SiteBreadcrumb = () => {
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();

  if (pathname === "/" || HIDDEN_PREFIXES.some((p) => pathname.startsWith(p))) {
    return null;
  }

  const segments = pathname.split("/").filter(Boolean);
  if (segments.length === 0) return null;

  const baseCrumbs = segments.map((seg, idx) => {
    const path = "/" + segments.slice(0, idx + 1).join("/");
    return {
      label: humanise(seg),
      href: STEP_PAGES[path] ?? path,
      isLast: idx === segments.length - 1,
    };
  });

  // Reflect ?subcategory=<slug> as an additional trailing crumb so navigating
  // via query-param dropdowns is visible in the breadcrumb trail.
  const subSlug = searchParams.get("subcategory");
  const sub = findSubcategoryBySlug(subSlug);
  const crumbs = sub
    ? [
        ...baseCrumbs.map((c) => ({ ...c, isLast: false })),
        {
          label: sub.label,
          href: `${baseCrumbs[baseCrumbs.length - 1].href}?subcategory=${sub.slug}`,
          isLast: true,
        },
      ]
    : baseCrumbs;

  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://myhealthcheckup.co.uk";
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${origin}/` },
      ...crumbs.map((c, i) => ({
        "@type": "ListItem",
        position: i + 2,
        name: c.label,
        item: `${origin}${c.href}`,
      })),
    ],
  };

  // Structured data only — the visible breadcrumb strip was removed by design.
  return (
    <Helmet>
      <script type="application/ld+json">{serializeJsonLd(jsonLd)}</script>
    </Helmet>
  );
};

export default SiteBreadcrumb;
