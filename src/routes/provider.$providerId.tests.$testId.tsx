import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { CatalogueRouteNotFound } from "@/components/common/catalogue-route-status";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";
import {
  getProviderName,
  normalizeProviderId,
  PROVIDER_NAMES,
} from "@/constants/providers";
import {
  buildRouteHead,
  buildTestHead,
  notFoundHead,
} from "@/lib/seo/route-head";
import { priceHeadline } from "@/lib/collection-routes";
import { markRenderDegraded } from "@/lib/render-degraded";
import { statedBiomarkerCount } from "@/lib/resolve-test-fields";
import { isTestAddon } from "@/lib/test-addon-status";
import type { QueryClient } from "@tanstack/react-query";
import type { PricedTestData } from "@/utils/testSlugLookup";

const ProviderTestDetailPage = lazy(
  () => import("@/pages/ProviderTestDetailPage"),
);

/**
 * Loads the test itself, so the server-rendered
 * HTML carries the full page (name, price, biomarkers, booking details)
 * instead of a loading skeleton that only fills in after the scripts run.
 * The lookup module is imported on demand to keep it out of the startup
 * route bundle; the page component's chunk already shares it.
 *
 * "missing" means every query ran and none matched, so the route answers
 * 404. A lookup that failed is not a miss: it returns no test and the page
 * fetches it in the browser, as it did before, so an outage never turns
 * real test pages into 404s. That render is marked, so the page cache
 * does not keep it for the next visitor.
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
    markRenderDegraded();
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
  testId: string,
): Promise<boolean> => {
  try {
    const { soldOutTestsQuery } =
      await import("@/hooks/queries/useSoldOutTests");
    const ids = await queryClient.ensureQueryData(soldOutTestsQuery);
    return ids.includes(testId);
  } catch {
    return false;
  }
};

/**
 * The test's biomarkers with their library links. Read here so the server's
 * HTML names them: a query a component starts never finishes on the server. A
 * failed read leaves the row's own list on the page.
 */
const loadBiomarkers = async (
  queryClient: QueryClient,
  testId: string,
): Promise<void> => {
  const { testBiomarkerChipsQuery } =
    await import("@/services/BiomarkerLibraryService");
  await queryClient.prefetchQuery(testBiomarkerChipsQuery(testId));
};

/** The offer in the page's structured data is the price the page shows. */
const shownPrice = (test: PricedTestData) => {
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
        search: true,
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
    const lookup = await loadTest(providerId, params.testId);
    if (lookup.status === "missing") throw notFound();
    if (lookup.status === "failed") return { test: null, soldOut: false };
    const { test } = lookup;
    const [soldOut] = await Promise.all([
      loadSoldOut(context.queryClient, test.id),
      loadBiomarkers(context.queryClient, test.id),
    ]);
    return { test, soldOut };
  },
  head: ({ params, loaderData }) => {
    if (!loaderData) return notFoundHead();
    const { test, soldOut } = loaderData;
    const providerName = getProviderName(params.providerId);
    // The read failed: we cannot name the test, so we describe none.
    if (!test)
      return buildRouteHead({
        title: `${providerName} test`,
        description: `A private health test from ${providerName}.`,
        path: `/provider/${params.providerId}/tests/${params.testId}`,
      });
    return buildTestHead({
      providerId: params.providerId,
      providerName,
      // A test reached by its slug names the id address (the one in the
      // sitemap and in internal links) as canonical, so the two addresses
      // never compete as duplicates.
      testId: test.id,
      testName: test.test_name,
      ...shownPrice(test),
      inStock: soldOut ? false : test.in_stock,
      biomarkerCount: statedBiomarkerCount(test),
      biomarkerLabel: test.count_label,
      // An add-on cannot be bought on its own, so search engines do not list
      // its page.
      indexable: !isTestAddon({ ...test, provider_id: params.providerId }),
    });
  },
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
