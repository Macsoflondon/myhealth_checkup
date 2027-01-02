import { countLabel } from "@/lib/count-label";
import { measuredLabel } from "@/lib/measured-label";
import { ReadFailed } from "@/components/common/ReadFailed";
import { priceHeadline } from "@/lib/collection-routes";
import { AffiliateCommissionNote } from "@/components/compliance/AffiliateCommissionNote";
import { openAffiliateUrl } from "@/lib/affiliate/affiliate-tracking";
import { canBookDirect } from "@/lib/booking-link-state";
import { bookingWords } from "@/lib/booking-words";
import { useSoldOutTests } from "@/hooks/queries/useSoldOutTests";
import { SoldOutNotice } from "@/components/tests/SoldOutNotice";
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { getCancerTests } from "@/services/cancer-tests";
import { TestCardImage } from "@/components/tests/test-card-image";
import QuizCTABanner from "@/components/sections/QuizCTABanner";
import { useSearchParams, Link } from "@/lib/router-compat";
import {
  Shield,
  Activity,
  Heart,
  Target,
  Microscope,
  AlertCircle,
  Plus,
  Minus,
  ExternalLink,
  BookOpen,
} from "lucide-react";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { CancerScreeningDisclaimer } from "@/components/compliance/CancerScreeningDisclaimer";
import {
  CancerBiomarkerGroup,
  isForCancerType,
} from "@/components/compare/CancerBiomarkerGroup";
import { EnhancedComparisonTable } from "@/components/compare/EnhancedComparisonTable";
import { SaveComparisonDialog } from "@/components/compare/SaveComparisonDialog";
import { clinicalReviewCell } from "@/lib/clinical-review";
import { useReviewFacts } from "@/hooks/queries/useReviewFacts";
import { useAuth } from "@/context/AuthContext";
import { useEnhancedComparison } from "@/hooks/useEnhancedComparison";
import {
  CANCER_TYPES,
  getCancerTypeById,
} from "@/data/compare/cancerBiomarkers";
import { EnhancedTestData } from "@/types/comparison";
import PageBanner from "@/components/sections/PageBanner";
import { getTestDetailUrl } from "@/utils/providerRoutes";

const CANCER_TYPE_ICONS: Record<string, React.ElementType> = {
  all: Shield,
  prostate: Activity,
  ovarian: Heart,
  bowel: Target,
  breast: Heart,
  liver: AlertCircle,
  multi: Microscope,
};

/** The cheapest collection route, named. The comparison lists the others. */
const PriceWithRoute = ({ test }: { test: EnhancedTestData }) => {
  const headline = priceHeadline({
    price: test.basePrice,
    is_addon: test.is_addon,
    collection_routes: test.collection_routes,
  });
  return (
    <>
      {headline.text} · {headline.shortLabel}
    </>
  );
};

export default function CancerComparisonPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  // The address alone says which type is shown. Kept in state as well, the
  // back button changed the address and left the page as it was.
  const activeCancerType =
    getCancerTypeById(searchParams.get("type") ?? "")?.id ?? "all";
  const [activeTab, setActiveTab] = useState<string>("browse");

  const {
    selectedTests,
    addToComparison,
    removeFromComparison,
    clearComparison,
    comparisonResult,
    saveComparison,
    transformToEnhanced,
  } = useEnhancedComparison();
  const { user } = useAuth();
  const { isSoldOut } = useSoldOutTests();

  const {
    data: cancerTests = [],
    isLoading,
    isError,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ["cancer-comparison-tests"],
    queryFn: getCancerTests,
    select: (rows) => rows.map(transformToEnhanced),
  });

  const { reviewOf } = useReviewFacts(cancerTests.map((test) => test.id));

  // Filter tests by cancer type
  const filteredTests = useMemo(() => {
    if (activeCancerType === "all") return cancerTests;

    const cancerType = getCancerTypeById(activeCancerType);
    if (!cancerType) return cancerTests;

    return cancerTests.filter((test) => isForCancerType(test, cancerType));
  }, [cancerTests, activeCancerType]);

  const handleCancerTypeChange = (type: string) => {
    setSearchParams({ type });
  };

  const isTestSelected = (testId: string) =>
    selectedTests.some((t) => t.id === testId);

  const handleBookTest = (test: EnhancedTestData) => {
    if (isSoldOut(test.id)) return;
    if (canBookDirect(test.url, test.urlVerified)) {
      openAffiliateUrl(test.url, { placement: "comparison", testId: test.id });
    }
  };

  return (
    <>
      <Header />

      {/* Disclaimer Banner */}
      <CancerScreeningDisclaimer variant="banner" />

      <main className="min-h-screen bg-background">
        <PageBanner
          title="Compare cancer screening tests"
          subtitle="Compare cancer screening blood tests from UK providers. Find the right test for prostate, ovarian, bowel, and other cancer markers."
        >
          <div className="flex flex-wrap gap-4 justify-center mt-6">
            {filteredTests.length > 0 && (
              <Badge variant="outline" className="text-white border-white/30">
                {countLabel(
                  new Set(filteredTests.map((t) => t.providerId)).size,
                  "provider",
                )}
              </Badge>
            )}
            <Link
              to="/cancer-biomarkers-reference"
              className="inline-flex items-center text-sm text-primary hover:underline"
            >
              <BookOpen className="h-4 w-4 mr-1" />
              Biomarkers Reference Guide
            </Link>
          </div>
        </PageBanner>

        {/* Cancer Type Tabs */}
        <section className="border-b bg-muted/30">
          <div className="container mx-auto px-4">
            <div className="overflow-x-auto">
              <div className="flex gap-2 py-4 min-w-max">
                {CANCER_TYPES.map((type) => {
                  const Icon = CANCER_TYPE_ICONS[type.id] || Shield;
                  const isActive = activeCancerType === type.id;
                  return (
                    <Button
                      key={type.id}
                      variant={isActive ? "default" : "outline"}
                      size="sm"
                      aria-pressed={isActive}
                      onClick={() => handleCancerTypeChange(type.id)}
                      className="flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {type.name}
                    </Button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        <div className="container mx-auto px-4 py-8">
          {/* Full Disclaimer */}
          <div className="mb-8">
            <CancerScreeningDisclaimer variant="full" />
          </div>

          <Tabs
            value={activeTab}
            onValueChange={setActiveTab}
            className="space-y-6"
          >
            <TabsList className="grid w-full max-w-md grid-cols-3">
              <TabsTrigger value="browse">Browse tests</TabsTrigger>
              <TabsTrigger value="compare" disabled={selectedTests.length < 2}>
                Compare ({selectedTests.length})
              </TabsTrigger>
              <TabsTrigger value="biomarkers">Biomarkers</TabsTrigger>
            </TabsList>

            {/* Browse tests tab */}
            <TabsContent value="browse" className="space-y-6">
              {/* Selected Tests Bar */}
              {selectedTests.length > 0 && (
                <Card className="border-primary/20 bg-primary/5">
                  <CardContent className="py-4">
                    <div className="flex items-center justify-between flex-wrap gap-4">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium">
                          Selected for comparison:
                        </span>
                        {selectedTests.map((test) => (
                          <Badge
                            key={test.id}
                            variant="secondary"
                            className="flex items-center gap-1"
                          >
                            {test.provider}: {test.testName}
                            <button
                              type="button"
                              onClick={() => removeFromComparison(test.id)}
                              className="ml-1 hover:text-destructive"
                              aria-label={`Remove ${test.testName} from comparison`}
                            >
                              ×
                            </button>
                          </Badge>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={clearComparison}
                        >
                          Clear
                        </Button>
                        {selectedTests.length >= 2 && (
                          <Button
                            size="sm"
                            className="whitespace-nowrap"
                            onClick={() => setActiveTab("compare")}
                          >
                            Compare {selectedTests.length} tests
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Whether providers pay us commission, before the first Book button. */}
              <AffiliateCommissionNote />

              {/* Test Grid */}
              {isLoading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {[...Array(6)].map((_, i) => (
                    <Card key={i}>
                      <CardContent className="p-6">
                        <Skeleton className="h-8 w-24 mb-4" />
                        <Skeleton className="h-6 w-full mb-2" />
                        <Skeleton className="h-4 w-3/4 mb-4" />
                        <Skeleton className="h-10 w-full" />
                      </CardContent>
                    </Card>
                  ))}
                </div>
              ) : isError && cancerTests.length === 0 ? (
                <ReadFailed
                  message="We could not load the cancer screening tests just now."
                  busy={isFetching}
                  onRetry={() => void refetch()}
                />
              ) : filteredTests.length === 0 ? (
                <Card>
                  <CardContent className="py-12 text-center">
                    <Microscope className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                    <h3 className="text-lg font-medium mb-2">No tests found</h3>
                    <p className="text-muted-foreground">
                      No cancer screening tests match the current filter. Try
                      selecting a different category.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredTests.map((test) => {
                    const selected = isTestSelected(test.id);
                    const words = bookingWords(
                      { is_addon: test.is_addon, provider_id: test.providerId },
                      {
                        providerName: test.provider,
                        testName: test.testName,
                        standalone: {
                          text: "Book",
                          name: `Book ${test.testName} on ${test.provider}'s website (opens in a new tab)`,
                        },
                      },
                    );
                    return (
                      <Card
                        key={test.id}
                        className={`transition-all ${selected ? "ring-2 ring-primary" : ""}`}
                      >
                        <CardHeader className="pb-3">
                          <div className="flex items-center justify-between mb-2">
                            <TestCardImage
                              imageUrl={test.image_url}
                              testName={test.testName}
                              providerName={test.provider}
                              className="h-6 w-24"
                            />
                            <Badge variant="secondary">
                              <PriceWithRoute test={test} />
                            </Badge>
                          </div>
                          <CardTitle className="text-base">
                            <Link
                              to={getTestDetailUrl(test.providerId, test.id)}
                              className="line-clamp-2 min-h-6 hover:underline"
                            >
                              {test.testName}
                            </Link>
                          </CardTitle>
                          <CardDescription className="line-clamp-2">
                            {test.description}
                          </CardDescription>
                        </CardHeader>
                        <CardContent>
                          <div className="flex flex-wrap gap-2 mb-4 text-xs">
                            <Badge variant="outline">
                              {measuredLabel({
                                count_label: test.countLabel,
                                biomarker_count: test.biomarkerCount,
                                biomarkers_list: test.biomarkersList,
                              }) ?? "Biomarkers not stated"}
                            </Badge>
                            <Badge variant="outline">
                              {test.turnaround || "Turnaround not stated"}
                            </Badge>
                            {clinicalReviewCell(reviewOf(test.id))
                              ?.included && (
                              <Badge className="bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300">
                                Clinical review included
                              </Badge>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              variant={selected ? "destructive" : "outline"}
                              size="sm"
                              className="flex-1"
                              onClick={() =>
                                selected
                                  ? removeFromComparison(test.id)
                                  : addToComparison(test)
                              }
                              disabled={!selected && selectedTests.length >= 4}
                            >
                              {selected ? (
                                <>
                                  <Minus className="h-4 w-4 mr-1" />
                                  Remove
                                </>
                              ) : (
                                <>
                                  <Plus className="h-4 w-4 mr-1" />
                                  Compare
                                </>
                              )}
                            </Button>
                            <Button variant="outline" size="sm" asChild>
                              <Link
                                to={getTestDetailUrl(test.providerId, test.id)}
                              >
                                View details
                              </Link>
                            </Button>
                            {isSoldOut(test.id) ? (
                              <SoldOutNotice />
                            ) : (
                              canBookDirect(test.url, test.urlVerified) && (
                                <Button
                                  variant="default"
                                  size="sm"
                                  // "See this add-on at <provider>" is wider
                                  // than the card on one line.
                                  className={
                                    words.isAddon
                                      ? "h-auto min-h-9 basis-full whitespace-normal py-2"
                                      : undefined
                                  }
                                  aria-label={words.name}
                                  onClick={() => handleBookTest(test)}
                                >
                                  <ExternalLink className="h-4 w-4" />
                                  <span className="sr-only sm:not-sr-only sm:ml-1">
                                    {words.text}
                                  </span>
                                </Button>
                              )
                            )}
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </TabsContent>

            {/* Compare Tab */}
            <TabsContent value="compare" className="space-y-6">
              {comparisonResult && (
                <>
                  <div className="flex justify-between items-center">
                    <h2 className="text-xl font-semibold">
                      Side-by-side comparison
                    </h2>
                    {user && (
                      <SaveComparisonDialog
                        onSave={saveComparison}
                        testCount={selectedTests.length}
                      />
                    )}
                  </div>

                  <EnhancedComparisonTable
                    result={comparisonResult}
                    onRemoveTest={removeFromComparison}
                    onBookTest={handleBookTest}
                  />
                  <AffiliateCommissionNote />

                  <CancerBiomarkerGroup
                    selectedTests={selectedTests}
                    cancerTypeFilter={activeCancerType}
                  />
                </>
              )}
            </TabsContent>

            {/* Biomarkers Tab */}
            <TabsContent value="biomarkers" className="space-y-6">
              <CancerBiomarkerGroup
                selectedTests={selectedTests}
                cancerTypeFilter={activeCancerType}
              />

              {selectedTests.length === 0 && (
                <Card className="border-dashed">
                  <CardContent className="py-8 text-center">
                    <p className="text-muted-foreground">
                      Select tests from the "Browse tests" tab to see detailed
                      biomarker coverage comparison.
                    </p>
                  </CardContent>
                </Card>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </main>

      <section className="bg-white py-12 px-4 sm:px-6">
        <div className="max-w-[1280px] mx-auto">
          <QuizCTABanner />
        </div>
      </section>
      <Footer />
    </>
  );
}
