import { useState, useMemo } from "react";
import { AffiliateCommissionNote } from "@/components/compliance/AffiliateCommissionNote";
import QuizCTABanner from "@/components/sections/QuizCTABanner";
import { useQuery } from "@tanstack/react-query";
import { Helmet } from "react-helmet-async";
import { supabase } from "@/integrations/supabase/client";
import { priceHeadline } from "@/lib/collection-routes";
import { DEFAULT_MEDICHECKS_SORT } from "@/lib/listing-order";
import { priceRows } from "@/lib/viewPricing";
import MainLayout from "@/layouts/MainLayout";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CollectionHeader,
  SortControl,
  MedichecksTestCard,
  CollectionPagination,
  type MedichecksSortOption,
} from "@/components/providers/medichecks";

const ITEMS_PER_PAGE = 8;

/** The price each card shows, so the order agrees with what you see. */
const shownPrice = (test: Parameters<typeof priceHeadline>[0]): number =>
  priceHeadline(test).amount ?? Infinity;

const MedichecksMensHealthPage = () => {
  const [sortBy, setSortBy] = useState<MedichecksSortOption>(
    DEFAULT_MEDICHECKS_SORT,
  );
  const [currentPage, setCurrentPage] = useState(1);

  const { data: tests, isLoading } = useQuery({
    queryKey: ["medichecks-mens-health-tests"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("provider_tests")
        .select(
          "id, test_name, description, biomarker_count, sample_type, image_url",
        )
        .eq("provider_id", "medichecks")
        .eq("is_active", true)
        .or(
          "category.ilike.%men%,category.ilike.%male%,category.ilike.%testosterone%,category.ilike.%prostate%,category.ilike.%fertility%",
        );

      if (error) throw error;
      return priceRows(data ?? []);
    },
  });

  const sortedTests = useMemo(() => {
    if (!tests) return [];

    return [...tests].sort((a, b) => {
      switch (sortBy) {
        case "name-asc":
          return a.test_name.localeCompare(b.test_name);
        case "name-desc":
          return b.test_name.localeCompare(a.test_name);
        case "price-asc":
          return shownPrice(a) - shownPrice(b);
        case "price-desc":
          return shownPrice(b) - shownPrice(a);
        case "most-biomarkers":
        default:
          return (b.biomarker_count || 0) - (a.biomarker_count || 0);
      }
    });
  }, [tests, sortBy]);

  const totalPages = Math.ceil(sortedTests.length / ITEMS_PER_PAGE);

  const paginatedTests = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return sortedTests.slice(start, start + ITEMS_PER_PAGE);
  }, [sortedTests, currentPage]);

  const generateTestSlug = (testName: string) => {
    return testName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
  };

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <MainLayout>
      <Helmet>
        <title>Medichecks men's health tests | YourHealth Checkup</title>
        <meta
          name="description"
          content="Support your wellbeing with our Men's Health blood test collection. Check testosterone, prostate health, fertility and more with home test kits or clinic appointments."
        />
      </Helmet>

      <div className="min-h-screen bg-background">
        <CollectionHeader
          title="Men's Health Checks and Blood Tests"
          intro="Support your wellbeing with our Men's Health collection. Our range of health checks can help you learn more about what your body needs now, and how to set yourself up for the future. Whether you're looking to optimise your performance, check fertility, or monitor key hormones, we have a test for you."
          breadcrumb={["Men's Health Checks And Blood Tests"]}
        />

        <section className="py-6 md:py-8">
          <div className="container mx-auto px-4">
            <SortControl
              value={sortBy}
              onChange={setSortBy}
              resultCount={sortedTests.length}
            />

            {isLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {[...Array(8)].map((_, i) => (
                  <div
                    key={i}
                    className="bg-surface rounded-xl border border-border overflow-hidden"
                  >
                    <Skeleton className="h-10 w-full" />
                    <div className="p-5 space-y-3">
                      <Skeleton className="h-6 w-3/4" />
                      <Skeleton className="h-16 w-full" />
                      <Skeleton className="h-4 w-1/2" />
                      <Skeleton className="h-4 w-1/3" />
                      <Skeleton className="h-5 w-24" />
                      <Skeleton className="h-8 w-20 mx-auto" />
                      <Skeleton className="h-4 w-32 mx-auto" />
                      <Skeleton className="h-12 w-full" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <>
                <AffiliateCommissionNote className="mb-4" />
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                  {paginatedTests.map((test) => (
                    <MedichecksTestCard
                      key={test.id}
                      id={test.id}
                      testName={test.test_name}
                      description={test.description}
                      biomarkerCount={test.biomarker_count}
                      price={test.price}
                      collectionRoutes={test.collection_routes}
                      sampleType={test.sample_type}
                      imageUrl={test.image_url}
                      slug={generateTestSlug(test.test_name)}
                    />
                  ))}
                </div>

                <CollectionPagination
                  currentPage={currentPage}
                  totalPages={totalPages}
                  onPageChange={handlePageChange}
                />
              </>
            )}
          </div>
        </section>
      </div>
      <section className="bg-white py-12 px-4 sm:px-6">
        <div className="max-w-[1280px] mx-auto">
          <QuizCTABanner />
        </div>
      </section>
    </MainLayout>
  );
};

export default MedichecksMensHealthPage;
