import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { CatalogueRouteNotFound } from "@/components/common/catalogue-route-status";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";
import {
  getProviderName,
  normalizeProviderId,
  PROVIDER_NAMES,
} from "@/constants/providers";
import { buildTestHead, notFoundHead } from "@/lib/seo/route-head";
import { priceHeadline } from "@/lib/collection-routes";
import { fetchTestSeoSummary } from "@/lib/seo/test-seo.functions";
import type { QueryClient } from "@tanstack/react-query";
import type { PricedTestData } from "@/utils/testSlugLookup";

const ProviderTestDetailPage = lazy(
  () => import("@/pages/ProviderTestDetailPage"),
);

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const humanise = (slug: string) =>
  UUID_PATTERN.test(slug)
    ? "Test details"
    : decodeURIComponent(slug)
        .replace(/-/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * Loads the test itself alongside the SEO summary, so the server-rendered
 * HTML carries the full page (name, price, biomarkers, booking details)
 * instead of a loading skeleton that only fills in after the scripts run.
 * The lookup module is imported on demand to keep it out of the startup
 * route bundle; the page component's chunk already shares it.
 *
 * "missing" means every query ran and none matched, so the route answers
 * 404. A lookup that failed is not a miss: it returns no test and the page
 * fetches it in the browser, as it did before, so an outage never turns
 * real test pages into 404s.
 */
const loadTest = async (
  providerId: string,
  testId: string,
): Promise<
  | { status: "found"; test: PricedTestData }
  | { status: "missing" }
  | { status: "failed" }
> => {
  try {
    const { findTestByIdOrSlug } = await import("@/utils/testSlugLookup");
    const test = await findTestByIdOrSlug(providerId, testId);
    return test ? { status: "found", test } : { status: "missing" };
  } catch (error) {
    console.error("[provider-test] loader lookup failed", error);
    return { status: "failed" };
  }
};

/**
 * Whether the listing marks the test sold out, for the page's structured
 * data. The root route reads the same list, so this makes no second request.
 * A failed read says nothing: stock that is not known changes nothing.
 */
const loadSoldOut = async (
  queryClient: QueryClient,
  testId: string | undefined,
): Promise<boolean> => {
  if (!testId) return false;
  try {
    const { soldOutTestsQuery } =
      await import("@/hooks/queries/useSoldOutTests");
    const ids = await queryClient.ensureQueryData(soldOutTestsQuery);
    return ids.includes(testId);
  } catch {
    return false;
  }
};

/** The offer in the page's structured data is the price the page shows. */
const shownPrice = (test: PricedTestData | null) => {
  if (!test) return { priceGbp: null, priceRoute: null };
  const { amount, label, note } = priceHeadline(test);
  return {
    priceGbp: amount,
    priceRoute: note ? `${label}. ${note}` : label,
  };
};

export const Route = createFileRoute("/provider/$providerId/tests/$testId")({
  // Same rules as the provider page: an alias or upper-case provider id
  // moves permanently to the canonical one, and an unknown provider is a
  // 404 without a database round trip.
  beforeLoad: ({ params }) => {
    const providerId = normalizeProviderId(params.providerId);
    if (providerId !== params.providerId) {
      throw redirect({
        to: "/provider/$providerId/tests/$testId",
        params: { providerId, testId: params.testId },
        statusCode: 301,
        replace: true,
      });
    }
    if (!Object.prototype.hasOwnProperty.call(PROVIDER_NAMES, providerId)) {
      throw notFound();
    }
  },
  loader: async ({ context, params }) => {
    const providerId = normalizeProviderId(params.providerId);
    const [seo, lookup] = await Promise.all([
      fetchTestSeoSummary({ data: { testId: params.testId } }).catch(
        () => null,
      ),
      loadTest(providerId, params.testId),
    ]);
    if (lookup.status === "missing") throw notFound();
    const test = lookup.status === "found" ? lookup.test : null;
    return {
      seo,
      test,
      soldOut: await loadSoldOut(context.queryClient, test?.id),
    };
  },
  head: ({ params, loaderData }) =>
    !loaderData
      ? notFoundHead()
      : buildTestHead({
          providerId: params.providerId,
          providerName:
            loaderData.seo?.providerName || getProviderName(params.providerId),
          // A test reached by its slug names the id address (the one in the
          // sitemap and in internal links) as canonical, so the two
          // addresses never compete as duplicates.
          testId: loaderData.test?.id ?? params.testId,
          testName:
            loaderData.seo?.testName ??
            loaderData.test?.test_name ??
            humanise(params.testId),
          ...shownPrice(loaderData.test),
          soldOut: loaderData.soldOut,
          biomarkerCount:
            loaderData.seo?.biomarkerCount ??
            loaderData.test?.biomarker_count ??
            null,
        }),
  component: ProviderTestRoute,
  notFoundComponent: CatalogueRouteNotFound,
});

function ProviderTestRoute() {
  const { providerId, testId } = Route.useParams();
  const { test } = Route.useLoaderData();
  return (
    <ProviderTestDetailPage
      providerId={normalizeProviderId(providerId)}
      initialTest={test}
      initialTestKey={testId}
    />
  );
}
