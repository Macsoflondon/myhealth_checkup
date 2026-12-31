import {
  Check,
  X,
  Clock,
  Stethoscope,
  Award,
  TrendingDown,
  Zap,
  FlaskConical,
  Wallet,
  Calculator,
} from "lucide-react";
import { Link } from "@/lib/router-compat";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import type { ComparisonResult, EnhancedTestData } from "@/types/comparison";
import { COLLECTION_METHOD_LABELS, formatPrice } from "@/lib/comparisonFormat";
import { clinicalReviewCell } from "@/lib/clinical-review";
import { useReviewFacts } from "@/hooks/queries/useReviewFacts";
import { priceHeadline, type PricedTest } from "@/lib/collection-routes";
import { RoutePrices } from "./route-prices";
import { getTestDetailUrl } from "@/utils/providerRoutes";
import { TestCardImage } from "@/components/tests/test-card-image";
import {
  AccreditationChips,
  NoAccreditationShown,
} from "@/components/providers/AccreditationBadges";
import { useProviderAccreditations } from "@/hooks/queries/useProviderAccreditations";
import { useSoldOutTests } from "@/hooks/queries/useSoldOutTests";
import { SoldOutNotice } from "@/components/tests/SoldOutNotice";

interface EnhancedComparisonTableProps {
  result: ComparisonResult;
  onRemoveTest: (testId: string) => void;
  onBookTest: (test: EnhancedTestData) => void;
}

const priced = (test: EnhancedTestData): PricedTest => ({
  price: test.basePrice,
  is_addon: test.is_addon,
  collection_routes: test.collection_routes,
});

/** Says no more than the provider does: nothing. */
const NotStated = () => (
  <>
    <span aria-hidden="true" className="text-muted-foreground">
      —
    </span>
    <span className="sr-only">Not stated</span>
  </>
);

const Dash = () => <span className="text-muted-foreground">—</span>;

export function EnhancedComparisonTable({
  result,
  onRemoveTest,
  onBookTest,
}: EnhancedComparisonTableProps) {
  const { tests, bestValue, fastestResults, mostComprehensive } = result;
  const { badgesFor } = useProviderAccreditations();
  const { isSoldOut } = useSoldOutTests();
  const { reviewOf } = useReviewFacts(tests.map((test) => test.id));

  const getBadges = (test: EnhancedTestData) => {
    const badges = [];
    if (test.id === bestValue) {
      badges.push(
        <Badge
          key="value"
          className="bg-green-500/20 text-green-700 border-green-500/30"
        >
          <TrendingDown className="w-3 h-3 mr-1" /> Lowest price with collection
        </Badge>,
      );
    }
    if (test.id === fastestResults) {
      badges.push(
        <Badge
          key="fast"
          className="bg-blue-500/20 text-blue-700 border-blue-500/30"
        >
          <Zap className="w-3 h-3 mr-1" /> Fastest
        </Badge>,
      );
    }
    if (test.id === mostComprehensive) {
      badges.push(
        <Badge
          key="comprehensive"
          className="bg-purple-500/20 text-purple-700 border-purple-500/30"
        >
          <FlaskConical className="w-3 h-3 mr-1" /> Most Comprehensive
        </Badge>,
      );
    }
    return badges;
  };

  const gridCols = {
    gridTemplateColumns: `200px repeat(${tests.length}, 1fr)`,
  } as const;

  return (
    <div className="w-full overflow-x-auto">
      <div className="min-w-[800px]">
        {/* Header Row */}
        <div className="grid gap-4" style={gridCols}>
          <div className="p-4 font-heading font-semibold text-foreground">
            Feature
          </div>
          {tests.map((test) => (
            <Card key={test.id} className="relative">
              <Button
                variant="ghost"
                size="icon"
                className="absolute top-2 right-2 h-6 w-6"
                onClick={() => onRemoveTest(test.id)}
              >
                <X className="h-4 w-4" />
              </Button>
              <CardHeader className="pb-2">
                <TestCardImage
                  displayWidth={180}
                  sizes="180px"
                  imageUrl={test.image_url}
                  testName={test.testName}
                  providerName={test.provider}
                  className="h-8 mb-2"
                />
                <CardTitle className="text-lg font-heading">
                  <Link
                    to={getTestDetailUrl(test.providerId, test.id)}
                    className="hover:underline"
                  >
                    {test.testName}
                  </Link>
                </CardTitle>
                <p className="text-sm text-muted-foreground">{test.provider}</p>
                <div className="text-xl font-bold text-[#e70d69] mt-1">
                  {priceHeadline(priced(test)).text}
                </div>
                <p className="text-xs font-medium">
                  {priceHeadline(priced(test)).label}
                </p>
                <div className="flex flex-wrap gap-1 mt-2">
                  {getBadges(test)}
                </div>
              </CardHeader>
            </Card>
          ))}
        </div>

        <Separator className="my-4" />

        {/* Standardised rows */}
        <div className="space-y-2">
          {/* 1. Biomarkers */}
          <div className="grid gap-4 items-center" style={gridCols}>
            <div className="p-4 text-sm font-medium flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-muted-foreground" />
              Biomarkers
            </div>
            {tests.map((test) => (
              <div
                key={test.id}
                className={`p-4 text-center text-lg font-semibold ${test.id === mostComprehensive ? "text-purple-600" : ""}`}
              >
                {test.countLabel || test.biomarkerCount || <Dash />}
              </div>
            ))}
          </div>

          {/* 2. Turnaround Time */}
          <div className="grid gap-4 items-center bg-muted/30" style={gridCols}>
            <div className="p-4 text-sm font-medium flex items-center gap-2">
              <Clock className="w-4 h-4 text-muted-foreground" />
              Turnaround Time
            </div>
            {tests.map((test) => (
              <div
                key={test.id}
                className={`p-4 text-center ${test.id === fastestResults ? "text-blue-600 font-semibold" : ""}`}
              >
                {test.turnaround || <Dash />}
              </div>
            ))}
          </div>

          {/* 3. Collection method */}
          <div className="grid gap-4 items-center" style={gridCols}>
            <div className="p-4 text-sm font-medium flex items-center gap-2">
              <Check className="w-4 h-4 text-muted-foreground" />
              Collection method
            </div>
            {tests.map((test) => (
              <div key={test.id} className="p-4 text-center text-sm">
                {test.collectionMethod ? (
                  <span className="inline-flex items-center gap-1.5 text-green-700">
                    <Check className="w-4 h-4" />
                    {COLLECTION_METHOD_LABELS[test.collectionMethod]}
                  </span>
                ) : (
                  <Dash />
                )}
              </div>
            ))}
          </div>

          {/* 4. Test price on its own */}
          <div className="grid gap-4 items-center" style={gridCols}>
            <div className="p-4 text-sm font-medium flex items-center gap-2">
              <Wallet className="w-4 h-4 text-muted-foreground" />
              Test price
            </div>
            {tests.map((test) => (
              <div key={test.id} className="p-4 text-center">
                {formatPrice(test.basePrice)}
              </div>
            ))}
          </div>

          {/* 5. Whole price of each way to give the sample */}
          <div
            className="grid gap-4 items-start bg-primary/5 rounded-lg"
            style={gridCols}
          >
            <div className="p-4 text-sm font-bold flex items-center gap-2">
              <Calculator className="w-4 h-4" />
              Price by collection route
            </div>
            {tests.map((test) => (
              <div key={test.id} className="p-4 text-center">
                <RoutePrices
                  test={priced(test)}
                  priceClassName={
                    test.id === bestValue ? "text-xl text-green-700" : "text-xl"
                  }
                />
              </div>
            ))}
          </div>

          {/* 6. Clinical review */}
          <div className="grid gap-4 items-center bg-muted/30" style={gridCols}>
            <div className="p-4 text-sm font-medium flex items-center gap-2">
              <Stethoscope className="w-4 h-4 text-muted-foreground" />
              Clinical review
            </div>
            {tests.map((test) => {
              const review = clinicalReviewCell(reviewOf(test.id));
              return (
                <div key={test.id} className="p-4 text-center text-sm">
                  {!review ? (
                    <NotStated />
                  ) : review.included ? (
                    <span className="text-green-700 inline-flex items-center gap-1">
                      <Check className="w-4 h-4" aria-hidden="true" />{" "}
                      {review.label}
                    </span>
                  ) : (
                    review.label
                  )}
                </div>
              );
            })}
          </div>

          {/* From the accreditation record, by provider. The row is left out
              when the record shows nothing for any test compared. */}
          {tests.some((test) => badgesFor(test.providerId).length > 0) && (
            <div className="grid gap-4 items-center" style={gridCols}>
              <div className="p-4 text-sm font-medium flex items-center gap-2">
                <Award className="w-4 h-4 text-muted-foreground" />
                Accreditation and registration
              </div>
              {tests.map((test) => (
                <div key={test.id} className="p-4 text-center">
                  <div className="flex flex-wrap gap-x-3 gap-y-1 justify-center text-xs">
                    <AccreditationChips
                      providerId={test.providerId}
                      fallback={<NoAccreditationShown />}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <Separator className="my-4" />

        {/* Action Buttons */}
        <div className="grid gap-4" style={gridCols}>
          <div className="p-4" />
          {tests.map((test) => (
            <div key={test.id} className="p-4 text-center">
              {isSoldOut(test.id) ? (
                <SoldOutNotice className="w-full h-10" />
              ) : (
                <Button
                  className="w-full bg-[#e70d69] hover:bg-[#e70d69]/90"
                  onClick={() => onBookTest(test)}
                >
                  Book this test
                </Button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
