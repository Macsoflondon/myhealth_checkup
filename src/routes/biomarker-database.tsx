import { createFileRoute } from "@tanstack/react-router";
import {
  CatalogueRouteError,
  CatalogueRouteNotFound,
} from "@/components/common/catalogue-route-status";
import { buildRouteHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const BiomarkerDatabasePage = lazy(
  () => import("@/pages/BiomarkerDatabasePage"),
);

const optionalString = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, 120) : undefined;

export const Route = createFileRoute("/biomarker-database")({
  validateSearch: (
    raw: Record<string, unknown>,
  ): { search?: string; category?: string; biomarker?: string } => ({
    search: optionalString(raw.search),
    category: optionalString(raw.category),
    biomarker: optionalString(raw.biomarker),
  }),
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    const { queryClient } = context;
    // The library service loads with this route, not in every page's entry script.
    const { libraryCategoriesQuery, libraryEntryQuery, libraryPagesQuery } =
      await import("@/services/BiomarkerLibraryService");
    // Server-rendered first page keeps the library crawlable; failures fall
    // back to client fetching rather than breaking the page.
    await Promise.allSettled([
      queryClient.ensureInfiniteQueryData(
        libraryPagesQuery(deps.search ?? "", deps.category ?? ""),
      ),
      queryClient.ensureQueryData(libraryCategoriesQuery()),
      deps.biomarker
        ? queryClient.ensureQueryData(libraryEntryQuery(deps.biomarker))
        : Promise.resolve(null),
    ]);
  },
  errorComponent: CatalogueRouteError,
  notFoundComponent: CatalogueRouteNotFound,
  head: () =>
    buildRouteHead({
      title: "Complete biomarker reference library | YourHealth Checkup",
      description:
        "A reference library of the biomarkers measured by UK private blood tests, what each one indicates and which panels include it.",
      path: "/biomarker-database",
    }),
  component: BiomarkerDatabasePage,
});
